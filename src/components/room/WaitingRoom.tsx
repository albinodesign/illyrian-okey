'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  ChevronRight,
  Clock,
  Copy,
  Crown,
  Link2,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Share2,
  SlidersHorizontal,
  UserMinus,
  UserPlus,
  WifiOff,
  X,
} from 'lucide-react';
import type { MatchSettings } from '../../shared/settings';
import type { PublicPlayer, RoomView } from '../../shared/protocol';
import { useApp } from '../providers/AppProvider';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog, Sheet } from '../ui/Sheet';
import { ProfileFields } from '../ui/ProfileFields';
import { RulesEditorSheet } from '../settings/RulesEditorSheet';
import { summarizeRules } from '../settings/MatchRules';
import { useCopy } from '../../lib/hooks';
import { inviteUrlFor, shareInvite } from '../../lib/ui';
import { gameSocket, newActionId } from '../../lib/socket';
import { errorMessageKey } from '../../lib/i18n';
import { validateDisplayName } from '../../lib/preferences';
import { LobbyChat } from './LobbyChat';

export function WaitingRoom({
  view,
  onLeave,
}: {
  view: RoomView;
  onLeave: () => Promise<boolean>;
}) {
  const { t, toast, playSound, haptic, profile, updateProfile, connection } = useApp();
  const { copied, copy } = useCopy();
  const [rulesOpen, setRulesOpen] = useState(false);
  const [seatMenu, setSeatMenu] = useState<PublicPlayer | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<PublicPlayer | null>(null);
  const [confirmHost, setConfirmHost] = useState<PublicPlayer | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftAvatar, setDraftAvatar] = useState(0);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [readyBusy, setReadyBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [menuBusy, setMenuBusy] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const lastChatIdRef = useRef<string | null>(null);

  const me = view.players.find((p) => p.seat === view.youSeat);
  const host = view.players.find((p) => p.isHost) ?? view.players[0]!;
  const isHost = view.hostSeat === view.youSeat;
  const present = view.players.length;
  const canStart =
    present === 4 && view.players.every((p) => p.ready && p.connected) && connection !== 'offline';

  const code = view.code;
  const link = inviteUrlFor(code);

  useEffect(() => {
    const lastId = view.chat[view.chat.length - 1]?.id ?? null;
    if (lastChatIdRef.current === null) {
      lastChatIdRef.current = lastId;
      return;
    }
    if (lastId === lastChatIdRef.current) return;
    const previousIndex = view.chat.findIndex((m) => m.id === lastChatIdRef.current);
    const fresh = previousIndex === -1 ? view.chat.slice(-1) : view.chat.slice(previousIndex + 1);
    lastChatIdRef.current = lastId;
    if (chatOpen) return;
    const incoming = fresh.filter((m) => m.kind !== 'system' && m.seat !== view.youSeat);
    if (incoming.length > 0) {
      setUnread((n) => n + incoming.length);
      playSound(incoming.some((m) => m.kind === 'quick') ? 'quick' : 'message');
    }
  }, [view.chat, view.youSeat, chatOpen, playSound]);

  useEffect(() => {
    if (!seatMenu) return;
    const fresh = view.players.find((p) => p.seat === seatMenu.seat) ?? null;
    if (!fresh) setSeatMenu(null);
    else if (fresh !== seatMenu) setSeatMenu(fresh);
  }, [view, seatMenu]);

  const doCopyCode = async () => {
    const ok = await copy('code', code);
    if (ok) {
      toast(t('lobby.codeCopied'), 'success');
      haptic(6);
    }
  };

  const doCopyLink = async () => {
    const ok = await copy('link', link);
    if (ok) {
      toast(t('lobby.linkCopied'), 'success');
      haptic(6);
    }
  };

  const doShare = async () => {
    haptic(6);
    const result = await shareInvite({
      title: t('brand.name'),
      text: t('lobby.shareText', { code, url: link }),
      url: link,
    });
    if (result === 'copied') toast(t('lobby.linkCopied'), 'success');
    if (result === 'failed') toast(t('error.GENERIC'), 'error');
  };

  const toggleReady = async () => {
    if (!me || readyBusy) return;
    setReadyBusy(true);
    haptic(8);
    const res = await gameSocket.request('room:setReady', { ready: !me.ready });
    setReadyBusy(false);
    if (!res.ok) {
      toast(t(errorMessageKey(res.error.code)), 'error');
      playSound('error');
    } else {
      playSound(me.ready ? 'deselect' : 'select');
    }
  };

  const startMatch = async () => {
    if (!isHost || starting || !canStart) return;
    setStarting(true);
    haptic([8, 30, 8]);
    const res = await gameSocket.request('room:start', { actionId: newActionId() });
    if (!res.ok) {
      setStarting(false);
      const message = t(errorMessageKey(res.error.code));
      toast(message, 'error');
      playSound('error');
    }
  };

  const saveRules = async (next: MatchSettings) => {
    const res = await gameSocket.request('room:updateSettings', { settings: next });
    if (res.ok) {
      toast(t('lobby.rulesChanged'), 'success');
      playSound('select');
    } else {
      toast(t(errorMessageKey(res.error.code)), 'error');
      playSound('error');
    }
  };

  const openProfile = () => {
    if (!me) return;
    setDraftName(me.name);
    setDraftAvatar(me.avatarId);
    setProfileError(null);
    setProfileOpen(true);
  };

  const saveProfile = async () => {
    if (profileSaving) return;
    const trimmed = draftName.replace(/\s+/g, ' ').trim();
    if (!validateDisplayName(trimmed)) {
      setProfileError(t('error.INVALID_NAME'));
      return;
    }
    setProfileSaving(true);
    const res = await gameSocket.request('room:updateProfile', { name: trimmed, avatarId: draftAvatar });
    setProfileSaving(false);
    if (res.ok) {
      updateProfile({ ...profile, name: trimmed, avatarId: draftAvatar });
      setProfileOpen(false);
      toast(t('lobby.profileSaved'), 'success');
      playSound('select');
    } else {
      setProfileError(t(errorMessageKey(res.error.code)));
    }
  };

  const transferHost = async () => {
    if (!confirmHost || menuBusy) return;
    setMenuBusy(true);
    const res = await gameSocket.request('room:transferHost', { seat: confirmHost.seat });
    setMenuBusy(false);
    setConfirmHost(null);
    if (res.ok) {
      toast(t('lobby.makeHost') + ' ✓', 'success');
    } else {
      toast(t(errorMessageKey(res.error.code)), 'error');
    }
  };

  const removePlayer = async () => {
    if (!confirmRemove || menuBusy) return;
    setMenuBusy(true);
    const res = await gameSocket.request('room:removePlayer', { seat: confirmRemove.seat });
    setMenuBusy(false);
    setConfirmRemove(null);
    if (!res.ok) toast(t(errorMessageKey(res.error.code)), 'error');
  };

  const confirmLeave = async () => {
    if (leaving) return;
    setLeaving(true);
    const ok = await onLeave();
    if (!ok) {
      setLeaving(false);
      setLeaveOpen(false);
    }
  };

  let hint: string;
  let hintOk = false;
  if (present < 4) {
    hint = t('lobby.hintPlayers', { n: present });
  } else {
    const offline = view.players.find((p) => !p.connected);
    const notReady = view.players.find((p) => !p.ready);
    if (offline) hint = t('lobby.hintOffline', { name: offline.name });
    else if (notReady) hint = t('lobby.hintNotReady', { name: notReady.name });
    else if (isHost) {
      hint = t('lobby.hintAllReady');
      hintOk = true;
    } else hint = t('lobby.hintNotHost', { name: host.name });
  }

  const seats = [0, 1, 2, 3] as const;

  return (
    <main className="screen screen-scroll">
      <div className="ambient-pattern" aria-hidden="true" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[-150px] h-[340px] w-[460px] -translate-x-1/2 rounded-full opacity-60 blur-3xl"
        style={{ background: 'radial-gradient(closest-side, rgba(123,33,43,.6), transparent)' }}
      />

      <div className="container-app relative z-10 mx-auto flex min-h-[100dvh] max-w-[480px] flex-col pb-[max(14px,var(--safe-bottom))] pt-[max(8px,var(--safe-top))]">
        {/* Header */}
        <header className="flex h-[50px] items-center justify-between">
          <button
            type="button"
            className="icon-btn"
            aria-label={t('lobby.leave')}
            onClick={() => setLeaveOpen(true)}
          >
            <LogOut size={18} />
          </button>
          <div className="text-center">
            <div className="text-[9px] font-bold uppercase tracking-[0.24em] text-[#c9a45c]">
              {t('lobby.waiting')}
            </div>
            <div className="mt-0.5 text-[12px] font-extrabold tracking-[0.08em] text-[#f4ead9]">{code}</div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="icon-btn relative"
              aria-label={chatOpen ? t('game.closeChat') : t('game.openChat')}
              onClick={() => {
                setUnread(0);
                setChatOpen(true);
              }}
            >
              <MessageCircle size={17} />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full border border-[#4a1016] bg-[#d0202e] px-1 text-[9px] font-extrabold text-white">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('lobby.share')}
              onClick={doShare}
            >
              <Share2 size={17} />
            </button>
          </div>
        </header>

        {/* Invite panel */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="panel mt-2 rounded-[22px] px-4 pb-3.5 pt-3.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="eyebrow text-[9px]">{t('lobby.inviteTitle')}</div>
              <button
                type="button"
                onClick={doCopyCode}
                aria-label={t('lobby.copyCodeAria', { code })}
                className="font-display mt-1 inline-flex items-center gap-2.5 text-[32px] font-bold leading-none tracking-[0.09em] text-[#f4ead9] active:opacity-80"
              >
                {code}
                <span className="grid h-7 w-7 place-items-center rounded-lg border border-[#c9a45c]/25 bg-[#c9a45c]/10 text-[#e6cc93]">
                  {copied === 'code' ? <Check size={14} /> : <Copy size={13} />}
                </span>
              </button>
            </div>
            <div className="mt-1 flex shrink-0 flex-col items-end">
              <span className="text-[10px] font-semibold text-[#8f8578]">
                {t('lobby.playersCount', { n: present })}
              </span>
              <div className="mt-1.5 flex gap-1">
                {view.players.map((p) => (
                  <span
                    key={p.seat}
                    className={`h-2 w-2 rounded-full ${p.connected ? 'bg-[#6fbf8f]' : 'bg-[#c9a45c]/40'}`}
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" className="btn btn-secondary btn-sm !h-[38px] !text-[12px] whitespace-nowrap" onClick={doCopyLink}>
              {copied === 'link' ? <Check size={14} /> : <Link2 size={14} />}
              {copied === 'link' ? t('common.copied') : t('lobby.copyLink')}
            </button>
            <button type="button" className="btn btn-gold btn-sm !h-[38px] !text-[12px] whitespace-nowrap" onClick={doShare}>
              <Share2 size={14} />
              {t('lobby.share')}
            </button>
          </div>
        </motion.section>

        {/* Seats */}
        <section className="mt-3 grid grid-cols-2 gap-2.5" aria-label={t('lobby.waiting')}>
          {seats.map((seat) => {
            const player = view.players.find((p) => p.seat === seat) ?? null;
            if (!player) {
              return (
                <div key={seat} className="seat-card" data-empty="true">
                  <span className="grid h-11 w-11 place-items-center rounded-full border border-dashed border-[#c9a45c]/35 text-[#c9a45c]/60">
                    <UserPlus size={18} />
                  </span>
                  <div className="mt-1 text-[12.5px] font-bold text-[#b8ac9c]">{t('lobby.emptySeat')}</div>
                  <div className="text-[10px] font-medium text-[#7d7368]">{t('lobby.emptySub')}</div>
                </div>
              );
            }
            const mine = player.seat === view.youSeat;
            const canManage = isHost && !mine;
            return (
              <motion.div
                key={seat}
                layout
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.25 }}
                className="seat-card"
                data-me={mine ? 'true' : 'false'}
                data-ready={player.ready && player.connected ? 'true' : 'false'}
              >
                {canManage && (
                  <button
                    type="button"
                    aria-label={`${t('lobby.seatMenu')} — ${player.name}`}
                    className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-lg border border-[#c9a45c]/18 bg-black/25 text-[#b9ad9c] active:scale-95"
                    onClick={() => setSeatMenu(player)}
                  >
                    <MoreHorizontal size={15} />
                  </button>
                )}
                {mine && (
                  <button
                    type="button"
                    aria-label={t('lobby.editProfile')}
                    className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-lg border border-[#c9a45c]/18 bg-black/25 text-[#b9ad9c] active:scale-95"
                    onClick={openProfile}
                  >
                    <Pencil size={13} />
                  </button>
                )}
                <Avatar avatarId={player.avatarId} size={54} />
                <div className="flex max-w-full items-center gap-1.5">
                  <span className="seat-name">{player.name}</span>
                  {mine && (
                    <span className="shrink-0 rounded-full bg-[#c9a45c]/18 px-1.5 py-0.5 text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-[#e6cc93]">
                      {t('lobby.you')}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-1">
                  {player.isHost && (
                    <span className="host-badge">
                      <Crown size={11} /> {t('common.host')}
                    </span>
                  )}
                  {!player.connected ? (
                    <span className="seat-ready-badge !text-[#f0b4b4]" data-offline="true">
                      <WifiOff size={11} /> {t('common.reconnecting')}
                    </span>
                  ) : player.ready ? (
                    <span className="seat-ready-badge">
                      <Check size={11} strokeWidth={3} /> {t('lobby.ready')}
                    </span>
                  ) : (
                    <span className="seat-ready-badge">
                      <Clock size={11} /> {t('lobby.notReady')}
                    </span>
                  )}
                </div>
              </motion.div>
            );
          })}
        </section>

        {/* Rules summary */}
        <button
          type="button"
          onClick={() => setRulesOpen(true)}
          className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-[#c9a45c]/20 bg-gradient-to-br from-[#241f1c] to-[#171412] px-3.5 py-3 text-left transition-colors hover:border-[#c9a45c]/40"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#c9a45c]/25 bg-[#c9a45c]/10 text-[#e6cc93]">
            <SlidersHorizontal size={16} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[9.5px] font-bold uppercase tracking-[0.18em] text-[#c9a45c]">
              {t('lobby.rulesTitle')}
            </span>
            <span className="mt-0.5 block truncate text-[13px] font-bold text-[#f4ead9]">
              {summarizeRules(view.settings, t)}
            </span>
          </span>
          <ChevronRight size={16} className="shrink-0 text-[#c9a45c]" />
        </button>

        {/* Bottom actions */}
        <div className="mt-auto pt-4">
          <p
            className={`mb-2.5 flex min-h-[18px] items-center justify-center gap-1.5 text-center text-[11.5px] font-semibold ${
              hintOk ? 'text-[#a9e3c0]' : 'text-[#a79c8e]'
            }`}
          >
            {hintOk && <Check size={13} strokeWidth={3} />}
            {hint}
          </p>

          {isHost ? (
            <div className="flex gap-2.5">
              <button
                type="button"
                className={`btn ${me?.ready ? 'btn-secondary' : 'btn-gold'} !h-[56px] flex-1 !rounded-[17px] !px-3 !text-[13.5px]`}
                onClick={toggleReady}
                disabled={readyBusy || starting}
                aria-pressed={Boolean(me?.ready)}
              >
                {me?.ready ? <X size={16} /> : <Check size={17} />}
                <span className="truncate">{me?.ready ? t('lobby.unsetReady') : t('lobby.setReady')}</span>
              </button>
              <button
                type="button"
                className="btn btn-primary !h-[56px] flex-[1.45] !rounded-[17px] !px-4 !text-[14.5px]"
                onClick={startMatch}
                disabled={!canStart || starting || readyBusy}
              >
                {starting ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    {t('lobby.starting')}
                  </>
                ) : (
                  t('lobby.start')
                )}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={`btn btn-lg w-full ${me?.ready ? 'btn-secondary' : 'btn-primary'}`}
              onClick={toggleReady}
              disabled={readyBusy || connection === 'offline'}
              aria-pressed={Boolean(me?.ready)}
            >
              {me?.ready ? <X size={18} /> : <Check size={18} />}
              {me?.ready ? t('lobby.unsetReady') : t('lobby.setReady')}
            </button>
          )}
        </div>
      </div>

      {/* Rules sheet */}
      <RulesEditorSheet
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        settings={view.settings}
        readOnly={!isHost}
        onSave={isHost ? saveRules : undefined}
        title={t('lobby.rulesTitle')}
      />

      {/* Seat actions */}
      <Sheet
        open={Boolean(seatMenu)}
        onClose={() => setSeatMenu(null)}
        title={
          <div className="flex items-center gap-3">
            {seatMenu && <Avatar avatarId={seatMenu.avatarId} size={38} />}
            <div>
              <div className="font-display text-[25px] font-semibold leading-none text-[#f4ead9]">
                {seatMenu?.name}
              </div>
              <div className="mt-1 text-[9.5px] font-bold uppercase tracking-[0.16em] text-[#c9a45c]">
                {t('lobby.seatMenu')}
              </div>
            </div>
          </div>
        }
      >
        {seatMenu && (
          <div className="flex flex-col gap-2 pb-2">
            {!seatMenu.isHost && (
              <button
                type="button"
                className="btn btn-secondary w-full !justify-start"
                onClick={() => {
                  const target = seatMenu;
                  setSeatMenu(null);
                  setConfirmHost(target);
                }}
              >
                <Crown size={17} className="text-[#e6cc93]" />
                {t('lobby.makeHost')}
              </button>
            )}
            <button
              type="button"
              className="btn btn-danger w-full !justify-start"
              onClick={() => {
                const target = seatMenu;
                setSeatMenu(null);
                setConfirmRemove(target);
              }}
            >
              <UserMinus size={17} />
              {t('lobby.remove')}
            </button>
          </div>
        )}
      </Sheet>

      {/* Profile sheet */}
      <Sheet open={profileOpen} onClose={() => setProfileOpen(false)} title={t('profile.title')}>
        <ProfileFields
          name={draftName}
          onNameChange={(value) => {
            setDraftName(value);
            if (profileError) setProfileError(null);
          }}
          avatarId={draftAvatar}
          onAvatarChange={(value) => {
            setDraftAvatar(value);
            haptic(6);
          }}
          nameError={profileError}
          disabled={profileSaving}
        />
        <button
          type="button"
          className="btn btn-gold mt-5 w-full"
          onClick={saveProfile}
          disabled={profileSaving}
        >
          {profileSaving ? t('common.saving') : t('common.save')}
        </button>
      </Sheet>

      <ConfirmDialog
        open={Boolean(confirmHost)}
        title={t('lobby.makeHost')}
        body={t('lobby.makeHostConfirm', { name: confirmHost?.name ?? '' })}
        confirmLabel={t('lobby.makeHost')}
        cancelLabel={t('common.cancel')}
        tone="primary"
        busy={menuBusy}
        onConfirm={transferHost}
        onCancel={() => setConfirmHost(null)}
      />
      <ConfirmDialog
        open={Boolean(confirmRemove)}
        title={t('lobby.remove')}
        body={t('lobby.removeConfirm', { name: confirmRemove?.name ?? '' })}
        confirmLabel={t('lobby.remove')}
        cancelLabel={t('common.cancel')}
        busy={menuBusy}
        onConfirm={removePlayer}
        onCancel={() => setConfirmRemove(null)}
      />
      <ConfirmDialog
        open={leaveOpen}
        title={t('lobby.leaveTitle')}
        body={t('lobby.leaveBody')}
        confirmLabel={t('lobby.leave')}
        cancelLabel={t('common.cancel')}
        busy={leaving}
        onConfirm={confirmLeave}
        onCancel={() => setLeaveOpen(false)}
      />
      <LobbyChat
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        chat={view.chat}
        youSeat={view.youSeat}
        players={view.players}
      />
    </main>
  );
}

