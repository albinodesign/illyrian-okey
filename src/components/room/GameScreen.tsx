'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowDownToLine,
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  Hash,
  Hand,
  Layers,
  LogOut,
  Menu as MenuIcon,
  MessageCircle,
  Palette,
  Settings,
  SmilePlus,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import type {
  AckResult,
  ChatMessage,
  ClientToServerEvents,
  QuickChatId,
  ReactionEmoji,
  ReactionEvent,
  RoomView,
} from '../../shared/protocol';
import { REACTION_EMOJIS } from '../../shared/protocol';
import { useApp } from '../providers/AppProvider';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog, Sheet } from '../ui/Sheet';
import { SettingsPanel } from '../settings/SettingsPanel';
import { QuickRules } from '../rules/Rules';
import { OpponentChip } from '../game/OpponentChip';
import { CenterTable } from '../game/CenterTable';
import { TileRack } from '../game/TileRack';
import { ChatPanel, systemText } from '../game/ChatPanel';
import { MatchResultsOverlay, RoundResultsOverlay } from '../game/Results';
import { physicalTileLabel } from '../game/Tile';
import { useCountdown, useElementHeight, useLatest, useMediaQuery } from '../../lib/hooks';
import { useRackOrder } from '../../lib/useRackOrder';
import { gameSocket, newActionId } from '../../lib/socket';
import { errorMessageKey } from '../../lib/i18n';
import { copyText, formatCountdown, inviteUrlFor, isWild } from '../../lib/ui';

type ActionKind = 'draw' | 'take' | 'discard' | 'pass' | 'next' | 'playAgain' | 'leave' | null;

export function GameScreen({
  view,
  reactions,
  onLeave,
}: {
  view: RoomView;
  reactions: ReactionEvent[];
  onLeave: () => Promise<boolean>;
}) {
  const { t, prefs, updatePrefs, connection, toast, playSound, haptic } = useApp();
  const round = view.round;
  const youSeat = view.youSeat;

  // Per-round state (this component is keyed by room + round number by RoomClient).
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<ActionKind>(null);
  const actionBusyRef = useRef<ActionKind>(null);
  const [dropActive, setDropActive] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const chatOpenRef = useLatest(chatOpen);
  const [unread, setUnread] = useState(0);
  const [reactionOpen, setReactionOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const discardDropRef = useRef<HTMLButtonElement | null>(null);
  const [dockRef, dockHeight] = useElementHeight<HTMLDivElement>();
  const landscape = useMediaQuery('(orientation: landscape) and (max-height: 600px)');

  const hand = round?.hand ?? [];
  const okey = round?.okey ?? { color: 'red' as const, number: 1 };

  const { mode: sortMode, setMode: setSortMode, reorderTo, orderedTiles } = useRackOrder({
    roomCode: view.code,
    roundNumber: round?.roundNumber ?? 1,
    seat: youSeat,
    hand,
    okey,
    defaultMode: prefs.sortMode,
  });

  const playersBySeat = useMemo(() => new Map(view.players.map((p) => [p.seat, p])), [view.players]);
  const me = playersBySeat.get(youSeat);
  const host = view.players.find((p) => p.isHost);

  const secondsLeft = useCountdown(
    round && round.phase !== 'round-over' && view.phase === 'active' ? round.turnDeadline : null,
  );

  const isHost = view.hostSeat === youSeat;
  const overlayRound = view.phase === 'active' && round?.phase === 'round-over' && view.lastRound ? view.lastRound : null;
  const overlayMatch = view.phase === 'finished' && view.match.matchResult ? view.match.matchResult : null;
  const interactive = view.phase === 'active' && round != null && round.phase !== 'round-over';
  const isMyTurn = interactive && round!.turnSeat === youSeat;

  const runAction = useCallback(
    async <T,>(kind: Exclude<ActionKind, null>, event: keyof ClientToServerEvents, payload: unknown): Promise<AckResult<T> | null> => {
      if (actionBusyRef.current) return null;
      actionBusyRef.current = kind;
      setActionBusy(kind);
      const result = await gameSocket.request<T>(event, payload);
      actionBusyRef.current = null;
      setActionBusy(null);
      if (!result.ok) {
        toast(t(errorMessageKey(result.error.code)), 'error');
        playSound('error');
      }
      return result;
    },
    [toast, t, playSound],
  );

  // Clear selection when it is no longer your turn or the tile disappeared.
  useEffect(() => {
    if (!isMyTurn) setSelectedId(null);
  }, [isMyTurn, round?.turnSeat]);

  useEffect(() => {
    if (selectedId && round && !round.hand.some((tile) => tile.id === selectedId)) {
      setSelectedId(null);
    }
  }, [round, selectedId]);

  useEffect(() => {
    if (overlayRound || overlayMatch) {
      setChatOpen(false);
      setReactionOpen(false);
      setDropActive(false);
    }
  }, [overlayRound, overlayMatch]);

  // -----------------------------------------------------------------------
  // Sound & toast cues driven by state updates
  // -----------------------------------------------------------------------
  const prevTurnRef = useRef<{ turnSeat: number; phase: string } | null>(null);
  const prevMoveSeqRef = useRef<number | null>(null);
  const lastChatIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!round) return;
    const phase = round.phase;
    const myActiveTurn = view.phase === 'active' && phase !== 'round-over' && round.turnSeat === youSeat;
    const prevTurn = prevTurnRef.current;
    const prevMoveSeq = prevMoveSeqRef.current;
    const moveSeq = round.lastMove?.seq ?? null;

    if (prevTurn === null) {
      // Initial mount of a round: announce your turn softly.
      if (myActiveTurn) {
        const timer = window.setTimeout(() => playSound('turn'), 260);
        prevTurnRef.current = { turnSeat: round.turnSeat, phase };
        prevMoveSeqRef.current = moveSeq;
        return () => window.clearTimeout(timer);
      }
    } else {
      if (round.turnSeat !== prevTurn.turnSeat && myActiveTurn) {
        playSound('turn');
        haptic(8);
      }
      if (moveSeq !== null && moveSeq !== prevMoveSeq && round.lastMove) {
        const move = round.lastMove;
        if (move.seat !== youSeat) {
          if (move.kind === 'draw') playSound('draw');
          else if (move.kind === 'take-discard') playSound('take');
          else if (move.kind === 'discard') playSound('discard');
          else if (move.kind === 'pass') playSound('discard');
        }
      }
    }
    prevTurnRef.current = { turnSeat: round.turnSeat, phase };
    prevMoveSeqRef.current = moveSeq;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.turnSeat, round?.phase, round?.lastMove?.seq, view.phase]);

  useEffect(() => {
    const chat = view.chat;
    const lastId = chat[chat.length - 1]?.id ?? null;
    if (lastChatIdRef.current === null) {
      lastChatIdRef.current = lastId;
      return;
    }
    if (lastId === lastChatIdRef.current) return;
    const previousIndex = chat.findIndex((m) => m.id === lastChatIdRef.current);
    const fresh: ChatMessage[] = previousIndex === -1 ? chat.slice(-1) : chat.slice(previousIndex + 1);
    lastChatIdRef.current = lastId;
    let unreadAdd = 0;
    for (const message of fresh) {
      if (message.kind === 'system') {
        // Connection & seat notices as subtle toasts (avoid spamming on initial sync).
        if (
          message.event.type === 'disconnected' ||
          message.event.type === 'reconnected' ||
          message.event.type === 'host-changed' ||
          message.event.type === 'kicked' ||
          message.event.type === 'match-abandoned'
        ) {
          toast(systemText(message.event, t), 'info');
        }
        continue;
      }
      if (message.seat === youSeat) continue;
      if (!chatOpenRef.current) unreadAdd += 1;
      if (message.kind === 'quick') playSound('quick');
      else playSound('message');
      if (message.kind === 'quick') {
        // Quick chat is also shown as a light toast so it is visible without opening chat.
        toast(`${message.name}: ${t(`quick.${message.quickId}`)}`, 'info');
      }
    }
    if (unreadAdd > 0) setUnread((n) => n + unreadAdd);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.chat]);

  // -----------------------------------------------------------------------
  // Gameplay handlers
  // -----------------------------------------------------------------------
  if (!round || !me) {
    return (
      <main className="game-screen" data-orientation={landscape ? 'landscape' : 'portrait'}>
        <div className="flex h-full items-center justify-center text-[#a79c8e]">{t('common.loading')}</div>
      </main>
    );
  }

  const topDiscard = round.discards.length > 0 ? round.discards[round.discards.length - 1]! : null;
  const lockedTileId =
    round.phase === 'awaiting-discard' && round.drawnFromDiscard ? round.drawnTileId : null;
  const canDiscardNow =
    isMyTurn && (round.phase === 'awaiting-discard' || round.phase === 'awaiting-first-discard');
  const selectedTile = selectedId ? round.hand.find((tile) => tile.id === selectedId) ?? null : null;
  const selectedLocked = Boolean(selectedId && lockedTileId && selectedId === lockedTileId);
  const discardDisabled = !selectedTile || selectedLocked || !canDiscardNow || actionBusy !== null;
  const canDrawNow = isMyTurn && round.phase === 'awaiting-draw' && round.stockCount > 0 && actionBusy === null;
  const canTakeNow =
    isMyTurn &&
    round.phase === 'awaiting-draw' &&
    topDiscard !== null &&
    topDiscard.bySeat === ((youSeat + 3) % 4) &&
    actionBusy === null;
  const canPassNow = isMyTurn && round.phase === 'awaiting-draw' && round.stockCount === 0 && actionBusy === null;

  const selectTile = (tileId: string) => {
    haptic(5);
    setSelectedId((prev) => {
      const next = prev === tileId ? null : tileId;
      playSound(next ? 'select' : 'deselect');
      return next;
    });
  };

  const handleDraw = async () => {
    if (!isMyTurn || round.phase !== 'awaiting-draw' || round.stockCount <= 0) return;
    const res = await runAction<{ drawn: true }>('draw', 'game:draw', { actionId: newActionId() });
    if (res?.ok) {
      playSound('draw');
      haptic(8);
    }
  };

  const handleTakeDiscard = async () => {
    if (!isMyTurn || round.phase !== 'awaiting-draw' || !topDiscard) return;
    const res = await runAction<{ taken: true }>('take', 'game:takeDiscard', { actionId: newActionId() });
    if (res?.ok) {
      playSound('take');
      haptic(10);
    }
  };

  const handleDiscard = async (tileId: string) => {
    if (!canDiscardNow || lockedTileId === tileId) return;
    if (!round.hand.some((tile) => tile.id === tileId)) return;
    const res = await runAction<{ won: boolean }>('discard', 'game:discard', {
      tileId,
      actionId: newActionId(),
    });
    if (res?.ok) {
      playSound('discard');
      haptic(12);
      setSelectedId(null);
      setDropActive(false);
    }
  };

  const handlePass = async () => {
    if (!canPassNow) return;
    const res = await runAction<{ ended: true }>('pass', 'game:pass', { actionId: newActionId() });
    if (res?.ok) playSound('discard');
  };

  const handleNextRound = async () => {
    if (!isHost) return;
    const res = await runAction<{ roundNumber: number }>('next', 'room:nextRound', {
      actionId: newActionId(),
    });
    if (res?.ok) {
      playSound('start');
      haptic(10);
    }
  };

  const handlePlayAgain = async () => {
    if (!isHost) return;
    const res = await runAction<{ phase: string }>('playAgain', 'room:playAgain', {
      actionId: newActionId(),
    });
    if (res?.ok) {
      playSound('start');
      haptic(10);
    }
  };

  const handleLeaveConfirm = async () => {
    if (leaving) return;
    setLeaving(true);
    const ok = await onLeave();
    if (!ok) {
      setLeaving(false);
      setLeaveOpen(false);
    }
  };

  const handleReturnHome = async () => {
    if (leaving) return;
    setLeaving(true);
    await onLeave();
    setLeaving(false);
  };

  const checkPointOverDiscard = (x: number, y: number): boolean => {
    const el = discardDropRef.current;
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    const pad = 14;
    return x >= rect.left - pad && x <= rect.right + pad && y >= rect.top - pad && y <= rect.bottom + pad;
  };

  // -----------------------------------------------------------------------
  // Chat & reactions
  // -----------------------------------------------------------------------
  const sendChat = async (text: string): Promise<boolean> => {
    const res = await gameSocket.request('chat:send', { text, actionId: newActionId() });
    if (!res.ok) {
      toast(t(errorMessageKey(res.error.code)), 'error');
      playSound('error');
      return false;
    }
    playSound('message');
    return true;
  };

  const sendQuick = async (quickId: QuickChatId) => {
    const res = await gameSocket.request('chat:quick', { quickId, actionId: newActionId() });
    if (!res.ok) {
      toast(t(errorMessageKey(res.error.code)), 'error');
      playSound('error');
      return;
    }
    playSound('quick');
  };

  const sendReaction = async (emoji: ReactionEmoji) => {
    const nonce = Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);
    setReactionOpen(false);
    haptic(8);
    const res = await gameSocket.request('reaction:send', { emoji, nonce });
    if (!res.ok) {
      toast(t(errorMessageKey(res.error.code)), 'error');
      playSound('error');
    } else {
      playSound('reaction');
    }
  };

  const openChat = () => {
    setReactionOpen(false);
    setChatOpen((open) => {
      const next = !open;
      if (next) setUnread(0);
      return next;
    });
  };

  const copyInvite = async () => {
    const url = inviteUrlFor(view.code);
    const ok = await copyText(url);
    if (ok) {
      setCopiedInvite(true);
      toast(t('lobby.linkCopied'), 'success');
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } else {
      toast(t('error.GENERIC'), 'error');
    }
  };

  // -----------------------------------------------------------------------
  // Turn status & layout helpers
  // -----------------------------------------------------------------------
  const currentPlayer = playersBySeat.get(round.turnSeat);
  let statusText: string;
  if (round.phase === 'round-over' || view.phase !== 'active') {
    statusText = t('game.statusRoundOver');
  } else if (round.turnSeat === youSeat) {
    statusText =
      round.phase === 'awaiting-first-discard'
        ? t('game.statusYourFirst')
        : round.phase === 'awaiting-draw'
          ? t('game.statusYourDraw')
          : t('game.statusYourDiscard');
  } else {
    const name = currentPlayer?.name ?? t('common.player');
    if (currentPlayer && !currentPlayer.connected) {
      statusText =
        secondsLeft !== null
          ? t('game.offlineWaiting', { name, time: formatCountdown(secondsLeft) })
          : t('game.offlineNoDeadline', { name });
    } else if (round.phase === 'awaiting-discard') {
      statusText = t('game.statusOtherDiscard', { name });
    } else {
      statusText = t('game.statusOtherDraw', { name });
    }
  }

  const rightSeat = ((youSeat + 1) % 4) as 0 | 1 | 2 | 3;
  const acrossSeat = ((youSeat + 2) % 4) as 0 | 1 | 2 | 3;
  const leftSeat = ((youSeat + 3) % 4) as 0 | 1 | 2 | 3;
  const rightPlayer = playersBySeat.get(rightSeat);
  const acrossPlayer = playersBySeat.get(acrossSeat);
  const leftPlayer = playersBySeat.get(leftSeat);

  // Discard hint content
  let discardHintText: string;
  if (selectedLocked) discardHintText = t('game.lockedHint');
  else if (!selectedTile) discardHintText = t('game.selectHint');
  else discardHintText = physicalTileLabel(selectedTile, okey, t);

  // Action hint for opponent's turn
  const waitingName = currentPlayer?.name ?? t('common.player');
  const actionWaitingText =
    currentPlayer && !currentPlayer.connected && secondsLeft !== null
      ? t('game.offlineWaiting', { name: waitingName, time: formatCountdown(secondsLeft) })
      : t('game.waitingOther', { name: waitingName });

  return (
    <main
      className="game-screen"
      data-orientation={landscape ? 'landscape' : 'portrait'}
      style={{ ['--dock-h' as string]: `${dockHeight || 214}px` }}
    >
      {/* Top bar */}
      <header className="game-top">
        <button
          type="button"
          className="icon-btn !h-9 !w-9 !rounded-xl"
          aria-label={t('game.menu')}
          onClick={() => {
            setReactionOpen(false);
            setMenuOpen(true);
          }}
        >
          <MenuIcon size={17} />
        </button>

        <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
          <span className="truncate rounded-full border border-[#c9a45c]/22 bg-black/25 px-2 py-[4px] text-[9px] font-extrabold tracking-[0.1em] text-[#c9a45c]">
            {view.code}
          </span>
          <span className="font-display whitespace-nowrap text-[18px] font-semibold leading-none text-[#f4ead9]">
            {t('game.round', { n: round.roundNumber })}
          </span>
          <span aria-hidden="true" className="hidden h-3 w-px bg-[#c9a45c]/25 xs:block" />
          <span className="hidden items-center gap-1 text-[10px] font-bold text-[#a79c8e] xs:inline-flex">
            <Layers size={11} className="text-[#c9a45c]" /> {me.score} {t('common.pts')}
          </span>
        </div>

        <button
          type="button"
          className="icon-btn relative !h-9 !w-9 !rounded-xl"
          aria-label={chatOpen ? t('game.closeChat') : t('game.openChat')}
          aria-expanded={chatOpen}
          onClick={openChat}
        >
          <MessageCircle size={17} />
          {unread > 0 && !chatOpen && (
            <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full border border-[#4a1016] bg-[#d0202e] px-1 text-[9px] font-extrabold text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
      </header>

      {/* Left opponent (previous player) */}
      <div className="game-left">
        {leftPlayer && (
          <OpponentChip
            player={leftPlayer}
            side="side"
            active={interactive && round.turnSeat === leftSeat}
            tileCount={round.handCounts[leftSeat]}
          />
        )}
      </div>

      {/* Center cluster: across opponent + table */}
      <div className="game-cluster">
        {acrossPlayer && (
          <OpponentChip
            player={acrossPlayer}
            side="across"
            active={interactive && round.turnSeat === acrossSeat}
            tileCount={round.handCounts[acrossSeat]}
          />
        )}
        <CenterTable
          round={round}
          canDraw={canDrawNow}
          canTake={canTakeNow}
          onDraw={handleDraw}
          onTake={handleTakeDiscard}
          discardDropRef={discardDropRef}
          dropActive={dropActive && canDiscardNow}
          statusText={statusText}
          statusMine={isMyTurn}
        />
      </div>

      {/* Right opponent (next player) */}
      <div className="game-right">
        {rightPlayer && (
          <OpponentChip
            player={rightPlayer}
            side="side"
            active={interactive && round.turnSeat === rightSeat}
            tileCount={round.handCounts[rightSeat]}
          />
        )}
      </div>

      {/* Bottom dock: own row, rack, action bar */}
      <div className="game-dock" ref={dockRef}>
        <div className="game-own-row" data-active={isMyTurn ? 'true' : 'false'}>
          <div className="own-identity">
            <Avatar avatarId={me.avatarId} size={landscape ? 20 : 24} />
            <span className="own-name">{me.name}</span>
            <span className="own-score">
              {me.score} {t('common.pts')}
            </span>
          </div>
          <div className="sort-controls" role="group" aria-label={t('settings.sort')}>
            <button
              type="button"
              className="sort-btn"
              data-active={sortMode === 'color' ? 'true' : 'false'}
              aria-pressed={sortMode === 'color'}
              aria-label={t('game.sortColorAria')}
              onClick={() => {
                setSortMode('color');
                haptic(5);
                playSound('tap');
              }}
            >
              <Palette size={11} /> {t('game.sortColor')}
            </button>
            <button
              type="button"
              className="sort-btn"
              data-active={sortMode === 'number' ? 'true' : 'false'}
              aria-pressed={sortMode === 'number'}
              aria-label={t('game.sortNumberAria')}
              onClick={() => {
                setSortMode('number');
                haptic(5);
                playSound('tap');
              }}
            >
              <Hash size={11} /> {t('game.sortNumber')}
            </button>
            <button
              type="button"
              className="sort-btn"
              data-active={sortMode === 'manual' ? 'true' : 'false'}
              aria-pressed={sortMode === 'manual'}
              aria-label={t('game.sortManualAria')}
              onClick={() => {
                setSortMode('manual');
                haptic(5);
                playSound('tap');
              }}
            >
              <Hand size={11} /> {t('game.sortManual')}
            </button>
          </div>
        </div>

        <TileRack
          tiles={orderedTiles}
          okey={okey}
          selectedId={selectedId}
          drawnTileId={round.drawnTileId}
          lockedTileId={lockedTileId}
          singleRow={landscape}
          canDropTile={(tileId) =>
            canDiscardNow && tileId !== lockedTileId && round.hand.some((tile) => tile.id === tileId) && actionBusy === null
          }
          isPointOverDiscard={checkPointOverDiscard}
          onSelect={selectTile}
          onReorder={reorderTo}
          onDropDiscard={(tileId) => void handleDiscard(tileId)}
          onDiscardHover={(active) => setDropActive(active)}
          onDragStart={() => {
            setReactionOpen(false);
            if (selectedId) setSelectedId(null);
          }}
        />

        <div className="game-action-bar">
          {isMyTurn && round.phase === 'awaiting-draw' ? (
            round.stockCount > 0 ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary action-btn !text-[13.5px]"
                  onClick={handleDraw}
                  disabled={!canDrawNow}
                >
                  <ArrowDownToLine size={16} />
                  {t('game.drawTile')}
                  <span className="action-btn-sub">· {round.stockCount}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary action-btn !text-[13.5px]"
                  onClick={handleTakeDiscard}
                  disabled={!canTakeNow || !topDiscard}
                >
                  {topDiscard ? (
                    <span className="action-mini-tile" data-color={isWild(topDiscard.tile, okey) ? okey.color : topDiscard.tile.kind === 'number' ? topDiscard.tile.color : okey.color}>
                      {isWild(topDiscard.tile, okey) ? okey.number : topDiscard.tile.kind === 'number' ? topDiscard.tile.number : okey.number}
                    </span>
                  ) : (
                    <Layers size={15} />
                  )}
                  {t('game.takeDiscard')}
                </button>
              </>
            ) : (
              <>
                {topDiscard && (
                  <button
                    type="button"
                    className="btn btn-primary action-btn !text-[13.5px]"
                    onClick={handleTakeDiscard}
                    disabled={!canTakeNow}
                  >
                    <span className="action-mini-tile" data-color={topDiscard.tile.kind === 'number' ? topDiscard.tile.color : okey.color}>
                      {topDiscard.tile.kind === 'number' ? (isWild(topDiscard.tile, okey) ? okey.number : topDiscard.tile.number) : okey.number}
                    </span>
                    {t('game.takeDiscard')}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary action-btn !text-[13.5px]"
                  onClick={handlePass}
                  disabled={!canPassNow}
                >
                  {t('game.endRound')}
                </button>
              </>
            )
          ) : isMyTurn &&
            (round.phase === 'awaiting-first-discard' || round.phase === 'awaiting-discard') ? (
            <>
              <div
                className="action-hint"
                data-locked={selectedLocked ? 'true' : 'false'}
                aria-live="polite"
              >
                {selectedTile && !selectedLocked && (
                  <span
                    className="action-mini-tile"
                    data-color={selectedTile.kind === 'number' ? (isWild(selectedTile, okey) ? okey.color : selectedTile.color) : okey.color}
                  >
                    {selectedTile.kind === 'number' ? selectedTile.number : okey.number}
                  </span>
                )}
                <span className="line-clamp-2 min-w-0">{discardHintText}</span>
              </div>
              <button
                type="button"
                className="btn btn-primary action-btn !flex-none !px-5 !text-[13.5px]"
                onClick={() => selectedId && void handleDiscard(selectedId)}
                disabled={discardDisabled}
              >
                {t('game.discardTile')}
              </button>
            </>
          ) : (
            <>
              <div className="action-hint" aria-live="polite">
                {currentPlayer && !currentPlayer.connected ? (
                  <WifiOff size={14} className="shrink-0 text-[#e3a2a2]" />
                ) : (
                  <span className="turn-dot shrink-0 !h-1.5 !w-1.5 !bg-[#e6cc93]" />
                )}
                <span className="truncate">
                  {round.phase === 'round-over' || view.phase !== 'active' ? statusText : actionWaitingText}
                </span>
              </div>
              {round.phase !== 'round-over' && view.phase === 'active' && (
                <div className="relative">
                  <button
                    type="button"
                    className="icon-btn !h-[46px] !w-[46px] !rounded-[14px]"
                    aria-label={t('game.reactAria')}
                    aria-expanded={reactionOpen}
                    onClick={() => setReactionOpen((open) => !open)}
                  >
                    <SmilePlus size={19} />
                  </button>
                  {reactionOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        aria-hidden="true"
                        onClick={() => setReactionOpen(false)}
                      />
                      <div className="reaction-pop" role="group" aria-label={t('game.reactions')}>
                        {REACTION_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            aria-label={t('game.reactWith', { emoji })}
                            onClick={() => void sendReaction(emoji)}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Chat panel (sits above the dock, never covers the rack or controls) */}
      <ChatPanel
        open={chatOpen}
        chat={view.chat}
        youSeat={youSeat}
        players={view.players}
        onClose={() => setChatOpen(false)}
        onSend={sendChat}
        onQuick={sendQuick}
      />

      {/* Reaction bubbles */}
      <div className="reaction-layer" aria-hidden="true">
        {reactions.map((reaction, index) => {
          const left = 18 + ((reaction.seat * 23 + index * 17) % 64);
          return (
            <ReactionBubble key={reaction.id} reaction={reaction} left={left} index={index} />
          );
        })}
      </div>

      {/* Offline banner while the socket reconnects */}
      {(connection === 'offline' || connection === 'connecting') && (
        <div className="reconnect-banner" role="alert">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#e6cc93]/30 border-t-[#e6cc93]" />
          <div className="min-w-0">
            <div className="text-[12px] font-extrabold text-[#f4ead9]">{t('game.reconnectingTitle')}</div>
            <div className="text-[10px] font-medium text-[#a79c8e]">{t('game.reconnectingSub')}</div>
          </div>
        </div>
      )}

      {/* Round results */}
      {overlayRound && (
        <RoundResultsOverlay
          view={view}
          outcome={overlayRound}
          busy={actionBusy === 'next'}
          onNextRound={() => void handleNextRound()}
        />
      )}

      {/* Match results */}
      {overlayMatch && (
        <MatchResultsOverlay
          view={view}
          busy={actionBusy === 'playAgain' || leaving}
          onPlayAgain={() => void handlePlayAgain()}
          onReturnHome={() => void handleReturnHome()}
        />
      )}

      {/* Menu sheet */}
      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title={t('game.menu')}>
        <div className="flex flex-col gap-2 pb-2">
          <div className="mb-1 flex items-center justify-between gap-3 rounded-2xl border border-[#c9a45c]/18 bg-black/25 px-3.5 py-3">
            <div className="min-w-0">
              <div className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#c9a45c]">
                {t('lobby.roomCode')}
              </div>
              <div className="font-display mt-1 text-[24px] font-bold leading-none tracking-[0.08em] text-[#f4ead9]">
                {view.code}
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm shrink-0" onClick={() => void copyInvite()}>
              {copiedInvite ? <Check size={14} /> : <Copy size={14} />}
              {copiedInvite ? t('common.copied') : t('game.copyInvite')}
            </button>
          </div>

          <button
            type="button"
            className="flex min-h-[50px] items-center gap-3 rounded-2xl border border-[#c9a45c]/16 bg-black/20 px-3.5 text-left transition-colors hover:border-[#c9a45c]/35"
            onClick={() => {
              setMenuOpen(false);
              setRulesOpen(true);
            }}
          >
            <BookOpen size={17} className="text-[#e6cc93]" />
            <span className="flex-1 text-[13.5px] font-bold text-[#f4ead9]">{t('rulesQuick.title')}</span>
            <ChevronRight size={15} className="text-[#c9a45c]" />
          </button>

          <button
            type="button"
            className="flex min-h-[50px] items-center gap-3 rounded-2xl border border-[#c9a45c]/16 bg-black/20 px-3.5 text-left transition-colors hover:border-[#c9a45c]/35"
            onClick={() => {
              setMenuOpen(false);
              setSettingsOpen(true);
            }}
          >
            <Settings size={17} className="text-[#e6cc93]" />
            <span className="flex-1 text-[13.5px] font-bold text-[#f4ead9]">{t('common.settings')}</span>
            <ChevronRight size={15} className="text-[#c9a45c]" />
          </button>

          <button
            type="button"
            className="flex min-h-[50px] items-center gap-3 rounded-2xl border border-[#c9a45c]/16 bg-black/20 px-3.5 text-left transition-colors hover:border-[#c9a45c]/35"
            onClick={() => updatePrefs({ sound: !prefs.sound })}
            aria-pressed={prefs.sound}
          >
            {prefs.sound ? <Volume2 size={17} className="text-[#e6cc93]" /> : <VolumeX size={17} className="text-[#8f8578]" />}
            <span className="flex-1 text-[13.5px] font-bold text-[#f4ead9]">
              {prefs.sound ? t('game.soundOn') : t('game.soundOff')}
            </span>
            <span className={`text-[10px] font-extrabold uppercase tracking-[0.12em] ${prefs.sound ? 'text-[#a9e3c0]' : 'text-[#8f8578]'}`}>
              {prefs.sound ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            className="btn btn-danger mt-2 min-h-[52px] w-full !justify-start !px-4"
            onClick={() => {
              setMenuOpen(false);
              setLeaveOpen(true);
            }}
          >
            <LogOut size={17} />
            {t('game.leaveConfirm')}
          </button>
        </div>
      </Sheet>

      <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title={t('settings.title')}>
        <SettingsPanel />
      </Sheet>

      <Sheet open={rulesOpen} onClose={() => setRulesOpen(false)} title={t('rulesQuick.title')}>
        <QuickRules />
      </Sheet>

      <ConfirmDialog
        open={leaveOpen}
        title={t('game.leaveTitle')}
        body={view.phase === 'active' ? t('game.leaveActive') : t('game.leaveFinished')}
        confirmLabel={t('game.leaveConfirm')}
        cancelLabel={t('game.leaveCancel')}
        tone="danger"
        busy={leaving}
        onConfirm={() => void handleLeaveConfirm()}
        onCancel={() => setLeaveOpen(false)}
      />

    </main>
  );
}

function ReactionBubble({
  reaction,
  left,
  index,
}: {
  reaction: ReactionEvent;
  left: number;
  index: number;
}) {
  const { reducedMotion } = useApp();
  if (reducedMotion) {
    return (
      <div className="reaction-bubble" style={{ left: `${left}%`, bottom: 230 + (index % 3) * 14 }}>
        {reaction.emoji}
      </div>
    );
  }
  return (
    <motion.div
      className="reaction-bubble"
      style={{ left: `${left}%`, bottom: 225 + (index % 3) * 16 }}
      initial={{ opacity: 0, y: 16, scale: 0.5 }}
      animate={{ opacity: [0, 1, 1, 0], y: -96, scale: [0.6, 1.14, 1, 0.92] }}
      transition={{ duration: 2.15, times: [0, 0.14, 0.76, 1], ease: 'easeOut' }}
    >
      {reaction.emoji}
    </motion.div>
  );
}
