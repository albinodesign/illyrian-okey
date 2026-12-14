'use client';

import { Check, Download, Info, Share, Smartphone } from 'lucide-react';
import { useApp } from '../providers/AppProvider';
import type { MotionPreference, SortMode } from '../../lib/preferences';
import type { Language } from '../../lib/i18n';

function ToggleRow({
  label,
  desc,
  checked,
  onChange,
}: {
  label: string;
  desc: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="setting-row">
      <div className="min-w-0">
        <div className="setting-label">{label}</div>
        <div className="setting-desc">{desc}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className="toggle"
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}

function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function SettingsPanel() {
  const { prefs, updatePrefs, t, playSound, canInstall, isStandalone, isIos, promptInstall, toast } = useApp();

  return (
    <div>
      <div className="eyebrow mb-1 mt-1">{t('settings.audioTitle')}</div>
      <div className="panel rounded-2xl px-4">
        <ToggleRow
          label={t('settings.sound')}
          desc={t('settings.soundDesc')}
          checked={prefs.sound}
          onChange={(sound) => {
            updatePrefs({ sound });
            if (sound) {
              // The toggle click is a user gesture, so unlock works before the test cue.
              window.setTimeout(() => playSound('select'), 0);
            }
          }}
        />
        <ToggleRow
          label={t('settings.haptics')}
          desc={t('settings.hapticsDesc')}
          checked={prefs.haptics}
          onChange={(haptics) => updatePrefs({ haptics })}
        />
      </div>

      <div className="eyebrow mb-1 mt-5">{t('settings.gameplayTitle')}</div>
      <div className="panel rounded-2xl px-4">
        <div className="setting-row !flex-col !items-start gap-2.5">
          <div>
            <div className="setting-label">{t('settings.motion')}</div>
            <div className="setting-desc">{t('settings.motionDesc')}</div>
          </div>
          <Segmented<MotionPreference>
            label={t('settings.motion')}
            value={prefs.motion}
            onChange={(motion) => updatePrefs({ motion })}
            options={[
              { value: 'system', label: t('settings.motionSystem') },
              { value: 'full', label: t('settings.motionFull') },
              { value: 'reduced', label: t('settings.motionReduced') },
            ]}
          />
        </div>
        <div className="setting-row !flex-col !items-start gap-2.5">
          <div>
            <div className="setting-label">{t('settings.language')}</div>
            <div className="setting-desc">{t('settings.languageDesc')}</div>
          </div>
          <Segmented<Language>
            label={t('settings.language')}
            value={prefs.language}
            onChange={(language) => updatePrefs({ language })}
            options={[
              { value: 'en', label: t('settings.langEnglish') },
              { value: 'sq', label: t('settings.langAlbanian') },
            ]}
          />
        </div>
        <div className="setting-row !flex-col !items-start gap-2.5">
          <div>
            <div className="setting-label">{t('settings.sort')}</div>
            <div className="setting-desc">{t('settings.sortDesc')}</div>
          </div>
          <Segmented<SortMode>
            label={t('settings.sort')}
            value={prefs.sortMode}
            onChange={(sortMode) => updatePrefs({ sortMode })}
            options={[
              { value: 'manual', label: t('settings.sortManual') },
              { value: 'color', label: t('settings.sortColor') },
              { value: 'number', label: t('settings.sortNumber') },
            ]}
          />
        </div>
      </div>

      <div className="eyebrow mb-1 mt-5">{t('settings.appTitle')}</div>
      <div className="panel rounded-2xl px-4 py-3.5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#c9a45c]/25 bg-[#c9a45c]/10 text-[#e6cc93]">
            <Smartphone size={17} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="setting-label">{t('settings.install')}</div>
            <div className="setting-desc">{t('settings.installDesc')}</div>
            {isStandalone ? (
              <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11.5px] font-bold text-emerald-200">
                <Check size={13} /> {t('settings.installed')}
              </div>
            ) : canInstall ? (
              <button
                type="button"
                className="btn btn-gold btn-sm mt-2.5"
                onClick={async () => {
                  const outcome = await promptInstall();
                  if (outcome === 'accepted') toast(t('settings.installed'), 'success');
                }}
              >
                <Download size={14} /> {t('settings.installButton')}
              </button>
            ) : isIos ? (
              <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#c9a45c]/18 bg-black/25 px-3 py-2 text-[11.5px] leading-relaxed text-[#d8cbb7]">
                <Share size={13} className="mt-0.5 shrink-0 text-[#e6cc93]" />
                <span>{t('settings.installIos')}</span>
              </div>
            ) : (
              <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#c9a45c]/18 bg-black/25 px-3 py-2 text-[11.5px] leading-relaxed text-[#d8cbb7]">
                <Info size={13} className="mt-0.5 shrink-0 text-[#e6cc93]" />
                <span>{t('settings.installDesc')}</span>
              </div>
            )}
            <p className="mt-2 text-[10.5px] leading-relaxed text-[#7d7368]">{t('settings.installNote')}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
