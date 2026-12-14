'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import { ArrowRight, Ticket, WifiOff } from 'lucide-react';
import { LogoLockup, LogoMark } from '../brand/Logo';
import { OrnamentLine } from '../brand/Ornament';
import { ProfileFields } from '../ui/ProfileFields';
import { useApp } from '../providers/AppProvider';
import type { RoomSummary } from '../../shared/protocol';
import { validateDisplayName } from '../../lib/preferences';
import { errorMessageKey } from '../../lib/i18n';

export function RoomLoading({ label }: { label?: string }) {
  return (
    <main className="screen flex min-h-[100dvh] flex-col items-center justify-center gap-5 px-6">
      <div className="animate-soft-pulse">
        <LogoMark size={84} />
      </div>
      <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.18em] text-[#a79c8e]">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#c9a45c]/30 border-t-[#e6cc93]" />
        {label ?? 'Loading…'}
      </div>
    </main>
  );
}

export function InvalidInvite() {
  const { t } = useApp();
  return (
    <main className="screen screen-scroll flex min-h-[100dvh] flex-col">
      <div className="container-app relative z-10 flex min-h-[100dvh] flex-1 flex-col items-center justify-center text-center">
        <LogoMark size={78} />
        <p className="eyebrow mt-5">{t('home.join')}</p>
        <h1 className="font-display mt-2 text-[34px] font-semibold leading-none text-[#f4ead9]">
          {t('lobby.invalidInviteTitle')}
        </h1>
        <p className="mt-3 max-w-[300px] text-[13px] leading-relaxed text-[#a79c8e]">
          {t('lobby.invalidInviteBody')}
        </p>
        <Link href="/" className="btn btn-primary mt-7 px-7">
          {t('common.home')}
        </Link>
      </div>
    </main>
  );
}

export function InviteGate({
  code,
  otherRoom,
  submitting,
  errorCode,
  onSubmit,
}: {
  code: string;
  otherRoom: RoomSummary | null;
  submitting: boolean;
  errorCode: string | null;
  onSubmit: (name: string, avatarId: number) => Promise<void>;
}) {
  const { t, profile, connection, haptic } = useApp();
  const [name, setName] = useState('');
  const [avatarId, setAvatarId] = useState(0);
  const [nameError, setNameError] = useState<string | null>(null);
  const touched = useRef(false);

  useEffect(() => {
    if (!touched.current && profile.name) setName(profile.name);
    if (!touched.current && profile.avatarId) setAvatarId(profile.avatarId);
  }, [profile]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const trimmed = name.replace(/\s+/g, ' ').trim();
    if (!validateDisplayName(trimmed)) {
      setNameError(t('error.INVALID_NAME'));
      document.getElementById('player-name')?.focus();
      return;
    }
    setNameError(null);
    haptic(8);
    await onSubmit(trimmed, avatarId);
  };

  const offline = connection === 'offline';

  return (
    <main className="screen screen-scroll">
      <div className="ambient-pattern" aria-hidden="true" />
      <div className="container-app relative z-10 flex min-h-[100dvh] flex-col pb-[max(22px,var(--safe-bottom))] pt-[max(14px,var(--safe-top))]">
        <header className="flex h-[48px] items-center justify-center">
          <LogoLockup compact />
        </header>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="flex flex-1 flex-col justify-center py-3"
        >
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              <LogoMark size={88} className="drop-shadow-[0_18px_24px_rgba(0,0,0,0.55)]" />
            </div>
            <OrnamentLine className="mt-4 w-[190px]" />
            <p className="eyebrow mt-3">{t('home.join')}</p>
            <h1 className="font-display mt-1.5 text-[38px] font-semibold leading-none text-[#f4ead9]">
              {t('lobby.invitedTitle')}
            </h1>
            <p className="mt-2 max-w-[280px] text-[13px] leading-relaxed text-[#a79c8e]">
              {t('lobby.invitedSub')}
            </p>
            <div className="mt-3.5 inline-flex items-center gap-2 rounded-full border border-[#c9a45c]/35 bg-[#c9a45c]/10 px-4 py-2">
              <span className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-[#c9a45c]">
                {t('lobby.roomCode')}
              </span>
              <span className="font-display text-[22px] font-bold leading-none tracking-[0.1em] text-[#f4ead9]">
                {code}
              </span>
            </div>
          </div>

          {otherRoom && (
            <Link
              href={`/room/${otherRoom.code}`}
              className="mx-auto mt-5 flex w-full max-w-[392px] items-center gap-3 rounded-2xl border border-[#c9a45c]/30 bg-[#c9a45c]/10 px-4 py-3 text-left"
            >
              <Ticket size={17} className="shrink-0 text-[#e6cc93]" />
              <span className="min-w-0 flex-1">
                <span className="block text-[9.5px] font-bold uppercase tracking-[0.16em] text-[#c9a45c]">
                  {t('home.returnTitle')}
                </span>
                <span className="mt-0.5 block truncate text-[12.5px] font-bold text-[#f4ead9]">
                  {t('lobby.otherRoom', { code: otherRoom.code })}
                </span>
              </span>
              <ArrowRight size={16} className="shrink-0 text-[#e6cc93]" />
            </Link>
          )}

          <form onSubmit={submit} className="mx-auto mt-6 w-full max-w-[392px]" noValidate>
            <ProfileFields
              name={name}
              onNameChange={(value) => {
                touched.current = true;
                setName(value);
                if (nameError) setNameError(null);
              }}
              avatarId={avatarId}
              onAvatarChange={(value) => {
                touched.current = true;
                setAvatarId(value);
                haptic(6);
              }}
              nameError={nameError}
              disabled={submitting}
            />

            {errorCode && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-3 text-[12.5px] leading-relaxed text-[#ffc4c4]"
              >
                {t(errorMessageKey(errorCode))}
                {(errorCode === 'ALREADY_IN_MATCH' || errorCode === 'ROOM_FULL' || errorCode === 'ROOM_IN_PROGRESS') &&
                  otherRoom && (
                    <Link
                      href={`/room/${otherRoom.code}`}
                      className="mt-1.5 block font-bold text-[#ffe0a3] underline underline-offset-2"
                    >
                      {t('lobby.returnToRoom', { code: otherRoom.code })}
                    </Link>
                  )}
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-lg mt-5 w-full" disabled={submitting || offline}>
              {submitting ? t('lobby.joining') : t('lobby.joinButton')}
            </button>
            {offline && (
              <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[11.5px] font-semibold text-[#e3a2a2]">
                <WifiOff size={13} /> {t('common.reconnecting')}
              </p>
            )}
          </form>
        </motion.div>
      </div>
    </main>
  );
}
