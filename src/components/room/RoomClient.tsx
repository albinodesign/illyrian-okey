'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LogoMark } from '../brand/Logo';
import {
  normalizeRoomCode,
  type ReactionEvent,
  type RoomSummary,
  type RoomSyncData,
  type RoomView,
} from '../../shared/protocol';
import { gameSocket, newActionId } from '../../lib/socket';
import { errorMessageKey } from '../../lib/i18n';
import { useApp } from '../providers/AppProvider';
import { InvalidInvite, InviteGate, RoomLoading } from './RoomGate';
import { WaitingRoom } from './WaitingRoom';
import { GameScreen } from './GameScreen';

function summaryFromView(view: RoomView): RoomSummary {
  return {
    code: view.code,
    phase: view.phase,
    playerCount: view.players.length,
    connectedCount: view.players.filter((p) => p.connected).length,
  };
}

export function RoomClient({ code }: { code: string }) {
  const router = useRouter();
  const { t, toast, updateProfile, playSound, connection } = useApp();
  const targetCode = useMemo(() => normalizeRoomCode(code), [code]);

  const [view, setView] = useState<RoomView | null>(null);
  const [otherRoom, setOtherRoom] = useState<RoomSummary | null>(null);
  const [syncDone, setSyncDone] = useState(false);
  const [syncFailed, setSyncFailed] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);
  const resyncRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    if (!targetCode) return;
    let cancelled = false;
    setView(null);
    setOtherRoom(null);
    setSyncDone(false);
    setSyncFailed(false);
    setJoinError(null);
    setReactions([]);

    const socket = gameSocket.getSocket();

    const apply = (next: RoomView) => {
      if (cancelled) return;
      if (next.code !== targetCode) {
        setOtherRoom(summaryFromView(next));
        return;
      }
      setOtherRoom(null);
      setView((prev) => {
        if (prev && prev.code === next.code && next.version < prev.version) return prev;
        return next;
      });
    };

    const sync = async () => {
      const result = await gameSocket.request<RoomSyncData>('room:sync', { code: targetCode });
      if (cancelled) return;
      if (result.ok) {
        setSyncFailed(false);
        if (result.data.room) {
          if (result.data.room.code === targetCode) apply(result.data.room);
          else setOtherRoom(summaryFromView(result.data.room));
        }
        setSyncDone(true);
      } else if (result.error.code !== 'TIMEOUT' && result.error.code !== 'NETWORK' && result.error.code !== 'SESSION_REQUIRED') {
        setSyncFailed(true);
        setSyncDone(true);
      }
    };
    resyncRef.current = sync;

    const onState = (next: RoomView) => apply(next);
    const onKicked = (payload: { code: string; reason: 'removed' | 'room-closed' | 'left' }) => {
      if (cancelled || payload.code !== targetCode) return;
      if (payload.reason === 'left') return;
      toast(t(payload.reason === 'removed' ? 'lobby.removed' : 'lobby.closed'), 'error');
      playSound('error');
      router.replace('/');
    };
    const onReaction = (event: ReactionEvent) => {
      if (cancelled) return;
      setReactions((prev) => [...prev.slice(-7), event]);
      window.setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== event.id));
      }, 2300);
    };
    const onConnect = () => {
      void sync();
    };

    socket.on('room:state', onState);
    socket.on('room:kicked', onKicked);
    socket.on('room:reaction', onReaction);
    socket.on('connect', onConnect);

    void sync();

    return () => {
      cancelled = true;
      socket.off('room:state', onState);
      socket.off('room:kicked', onKicked);
      socket.off('room:reaction', onReaction);
      socket.off('connect', onConnect);
      resyncRef.current = async () => undefined;
    };
  }, [targetCode, router, toast, t, playSound]);

  const handleJoin = useCallback(
    async (name: string, avatarId: number) => {
      if (!targetCode || joining) return;
      setJoining(true);
      setJoinError(null);
      const result = await gameSocket.request<{ code: string }>('room:join', {
        code: targetCode,
        name,
        avatarId,
      });
      if (result.ok) {
        updateProfile({ name, avatarId });
        playSound('start');
        void resyncRef.current();
      } else {
        setJoinError(result.error.code);
        playSound('error');
      }
      setJoining(false);
    },
    [targetCode, joining, updateProfile, playSound],
  );

  const handleLeave = useCallback(async (): Promise<boolean> => {
    const result = await gameSocket.request<{ left: true }>('room:leave', { actionId: newActionId() });
    if (result.ok) {
      router.replace('/');
      return true;
    }
    toast(t(errorMessageKey(result.error.code)), 'error');
    playSound('error');
    return false;
  }, [router, toast, t, playSound]);

  if (!targetCode) {
    return <InvalidInvite />;
  }

  if (view && view.code === targetCode) {
    if (view.phase === 'lobby') {
      return <WaitingRoom view={view} onLeave={handleLeave} />;
    }
    return (
      <GameScreen
        key={`${view.code}:${view.round?.roundNumber ?? 0}`}
        view={view}
        reactions={reactions}
        onLeave={handleLeave}
      />
    );
  }

  if (syncFailed) {
    return (
      <main className="screen flex min-h-[100dvh] flex-col items-center justify-center px-6 text-center">
        <LogoMark size={78} />
        <p className="eyebrow mt-5">{t('home.join')}</p>
        <h1 className="font-display mt-2 text-[34px] font-semibold leading-none text-[#f4ead9]">
          {t('lobby.unknownTitle')}
        </h1>
        <p className="mt-3 max-w-[300px] text-[13px] leading-relaxed text-[#a79c8e]">{t('error.GENERIC')}</p>
        <button type="button" className="btn btn-primary mt-6 px-7" onClick={() => window.location.reload()}>
          {t('common.retry')}
        </button>
      </main>
    );
  }

  if (!syncDone) {
    return <RoomLoading label={connection === 'offline' ? t('common.reconnecting') : t('common.loading')} />;
  }

  return (
    <InviteGate
      code={targetCode}
      otherRoom={otherRoom}
      submitting={joining}
      errorCode={joinError}
      onSubmit={handleJoin}
    />
  );
}

