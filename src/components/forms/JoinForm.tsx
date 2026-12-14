'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'motion/react';
import { ChevronRight, Ticket } from 'lucide-react';
import { PageHeader, ScreenAura } from '../ui/Chrome';
import { ProfileFields } from '../ui/ProfileFields';
import { useApp } from '../providers/AppProvider';
import { normalizeRoomCode, type RoomSummary } from '../../shared/protocol';
import { validateDisplayName } from '../../lib/preferences';
import { gameSocket } from '../../lib/socket';
import { errorMessageKey } from '../../lib/i18n';

export function JoinForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, profile, updateProfile, toast, playSound, haptic } = useApp();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [avatarId, setAvatarId] = useState(0);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formErrorCode, setFormErrorCode] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [currentRoom, setCurrentRoom] = useState<RoomSummary | null>(null);
  const touchedName = useRef(false);
  const touchedCode = useRef(false);

  useEffect(() => {
    const initial = searchParams.get('code');
    if (initial && !touchedCode.current) {
      const normalized = normalizeRoomCode(initial);
      setCode(normalized ?? initial);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!touchedName.current && profile.name) setName(profile.name);
    if (!touchedName.current && profile.avatarId) setAvatarId(profile.avatarId);
  }, [profile]);

  useEffect(() => {
    let alive = true;
    fetch('/api/me/room', { cache: 'no-store', credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { room: RoomSummary | null } | null) => {
        if (alive) setCurrentRoom(data?.room ?? null);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const normalized = normalizeRoomCode(code);
    if (!normalized) {
      setCodeError(t('join.invalidCode'));
      document.getElementById('table-code')?.focus();
      return;
    }
    const trimmed = name.replace(/\s+/g, ' ').trim();
    if (!validateDisplayName(trimmed)) {
      setNameError(t('error.INVALID_NAME'));
      document.getElementById('player-name')?.focus();
      return;
    }
    setCodeError(null);
    setNameError(null);
    setFormError(null);
    setFormErrorCode(null);
    setSubmitting(true);
    haptic(8);
    const result = await gameSocket.request<{ code: string }>('room:join', {
      code: normalized,
      name: trimmed,
      avatarId,
    });
    if (result.ok) {
      updateProfile({ name: trimmed, avatarId });
      playSound('start');
      router.push(`/room/${result.data.code}`);
      return;
    }
    setSubmitting(false);
    setFormErrorCode(result.error.code);
    const message = t(errorMessageKey(result.error.code));
    setFormError(message);
    toast(message, 'error');
    playSound('error');
  };

  return (
    <main className="screen screen-scroll">
      <ScreenAura />
      <div className="container-app relative z-10 flex min-h-[100dvh] flex-col pb-[max(20px,var(--safe-bottom))] pt-[max(8px,var(--safe-top))]">
        <PageHeader />
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="flex flex-1 flex-col"
        >
          <div className="mt-3">
            <p className="eyebrow">{t('home.join')}</p>
            <h1 className="font-display mt-1.5 text-[38px] font-semibold leading-[0.98] text-[#f4ead9]">
              {t('join.title')}
            </h1>
            <p className="mt-2.5 max-w-[330px] text-[13px] leading-relaxed text-[#a79c8e]">
              {t('join.subtitle')}
            </p>
          </div>

          {currentRoom && (
            <Link
              href={`/room/${currentRoom.code}`}
              className="mt-4 flex items-center gap-3 rounded-2xl border border-[#c9a45c]/30 bg-[#c9a45c]/10 px-4 py-3"
            >
              <Ticket size={17} className="shrink-0 text-[#e6cc93]" />
              <span className="min-w-0 flex-1">
                <span className="block text-[9.5px] font-bold uppercase tracking-[0.16em] text-[#c9a45c]">
                  {t('home.returnTitle')}
                </span>
                <span className="mt-0.5 block truncate text-[12.5px] font-bold text-[#f4ead9]">
                  {currentRoom.phase === 'active'
                    ? t('home.returnGame', { code: currentRoom.code })
                    : currentRoom.phase === 'lobby'
                      ? t('home.returnLobby', { code: currentRoom.code })
                      : t('home.returnResults', { code: currentRoom.code })}
                </span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-[#e6cc93]" />
            </Link>
          )}

          <form onSubmit={submit} className="mt-6 flex flex-1 flex-col" noValidate>
            <div>
              <label htmlFor="table-code" className="field-label">
                {t('join.codeLabel')}
              </label>
              <input
                id="table-code"
                name="code"
                type="text"
                className="text-input !h-[58px] !text-[19px] !font-extrabold uppercase tracking-[0.13em] placeholder:!font-bold placeholder:!tracking-[0.13em] placeholder:text-[#8a7f73]/55"
                value={code}
                onChange={(event) => {
                  touchedCode.current = true;
                  setCode(event.target.value);
                  if (codeError) setCodeError(null);
                }}
                placeholder={t('join.codePlaceholder')}
                maxLength={300}
                autoCapitalize="characters"
                autoComplete="off"
                autoCorrect="off"
                enterKeyHint="next"
                spellCheck={false}
                aria-invalid={codeError ? 'true' : undefined}
                aria-describedby={codeError ? 'table-code-error' : 'table-code-hint'}
                disabled={submitting}
              />
              {codeError ? (
                <p id="table-code-error" role="alert" className="mt-2 text-[12px] font-semibold text-[#ffb4b4]">
                  {codeError}
                </p>
              ) : (
                <p id="table-code-hint" className="mt-2 text-[11.5px] leading-relaxed text-[#8f8578]">
                  {t('join.codeHint')}
                </p>
              )}
            </div>

            <div className="mt-5">
              <ProfileFields
                name={name}
                onNameChange={(value) => {
                  touchedName.current = true;
                  setName(value);
                  if (nameError) setNameError(null);
                }}
                avatarId={avatarId}
                onAvatarChange={(value) => {
                  touchedName.current = true;
                  setAvatarId(value);
                  haptic(6);
                }}
                nameError={nameError}
                disabled={submitting}
              />
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-3 text-[12.5px] leading-relaxed text-[#ffc4c4]"
              >
                {formError}
                {formErrorCode === 'ALREADY_IN_MATCH' && currentRoom && (
                  <Link
                    href={`/room/${currentRoom.code}`}
                    className="mt-1.5 block font-bold text-[#ffe0a3] underline underline-offset-2"
                  >
                    {t('join.returnButton')}
                  </Link>
                )}
              </div>
            )}

            <div className="mt-auto pt-7">
              <button type="submit" className="btn btn-primary btn-lg w-full" disabled={submitting}>
                {submitting ? t('join.working') : t('join.submit')}
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </main>
  );
}
