'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { ChevronRight, SlidersHorizontal } from 'lucide-react';
import { PageHeader, ScreenAura } from '../../components/ui/Chrome';
import { ProfileFields } from '../../components/ui/ProfileFields';
import { RulesEditorSheet } from '../../components/settings/RulesEditorSheet';
import { summarizeRules } from '../../components/settings/MatchRules';
import { PlayerCountSelector } from '../../components/settings/PlayerCountSelector';
import { useApp } from '../../components/providers/AppProvider';
import { DEFAULT_MATCH_SETTINGS, type MatchSettings } from '../../shared/settings';
import { validateDisplayName } from '../../lib/preferences';
import { gameSocket } from '../../lib/socket';
import { errorMessageKey } from '../../lib/i18n';

export default function CreatePage() {
  const router = useRouter();
  const { t, profile, updateProfile, toast, playSound, haptic } = useApp();
  const [name, setName] = useState('');
  const [avatarId, setAvatarId] = useState(0);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [settings, setSettings] = useState<MatchSettings>(DEFAULT_MATCH_SETTINGS);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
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
    setFormError(null);
    setSubmitting(true);
    haptic(8);
    const result = await gameSocket.request<{ code: string }>('room:create', {
      name: trimmed,
      avatarId,
      settings,
    });
    if (result.ok) {
      updateProfile({ name: trimmed, avatarId });
      playSound('start');
      router.push(`/room/${result.data.code}`);
      return;
    }
    setSubmitting(false);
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
            <p className="eyebrow">{t('home.create')}</p>
            <h1 className="font-display mt-1.5 text-[38px] font-semibold leading-[0.98] text-[#f4ead9]">
              {t('create.title')}
            </h1>
            <p className="mt-2.5 max-w-[330px] text-[13px] leading-relaxed text-[#a79c8e]">
              {t('create.subtitle')}
            </p>
          </div>

          <form onSubmit={submit} className="mt-6 flex flex-1 flex-col" noValidate>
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

            <div className="mt-6">
              <div className="field-label">{t('players.sectionTitle')}</div>
              <div className="rounded-2xl border border-[#c9a45c]/18 bg-black/20 p-2.5">
                <PlayerCountSelector
                  value={settings.playerCount}
                  onChange={(playerCount) => setSettings((prev) => ({ ...prev, playerCount }))}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="mt-6 flex w-full items-center gap-3 rounded-2xl border border-[#c9a45c]/20 bg-gradient-to-br from-[#241f1c] to-[#171412] px-4 py-3.5 text-left transition-colors hover:border-[#c9a45c]/40"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#c9a45c]/25 bg-[#c9a45c]/10 text-[#e6cc93]">
                <SlidersHorizontal size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[9.5px] font-bold uppercase tracking-[0.18em] text-[#c9a45c]">
                  {t('create.rules')}
                </span>
                <span className="mt-0.5 block truncate text-[13.5px] font-bold text-[#f4ead9]">
                  {t('lobby.playersSuffix', { n: settings.playerCount })} · {summarizeRules(settings, t)}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-bold text-[#e6cc93]">
                {t('create.editRules')}
                <ChevronRight size={14} />
              </span>
            </button>

            {formError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-3 text-[12.5px] leading-relaxed text-[#ffc4c4]"
              >
                {formError}
                {formError === t('error.ALREADY_IN_MATCH') && (
                  <Link href="/" className="ml-1 font-bold text-[#ffe0a3] underline underline-offset-2">
                    {t('common.home')}
                  </Link>
                )}
              </div>
            )}

            <div className="mt-auto pt-7">
              <button type="submit" className="btn btn-primary btn-lg w-full" disabled={submitting}>
                {submitting ? t('create.working') : t('create.submit')}
              </button>
            </div>
          </form>
        </motion.div>
      </div>

      <RulesEditorSheet
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        settings={settings}
        onSave={(next) => {
          setSettings(next);
          haptic(6);
        }}
      />
    </main>
  );
}
