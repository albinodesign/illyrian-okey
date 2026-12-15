'use client';

import { Minus, Plus } from 'lucide-react';
import {
  SETTINGS_LIMITS,
  type EndCondition,
  type MatchSettings,
} from '../../shared/settings';
import { useApp } from '../providers/AppProvider';
import { PlayerCountSelector } from './PlayerCountSelector';

export function summarizeRules(settings: MatchSettings, t: (key: string, vars?: Record<string, string | number>) => string): string {
  return t('lobby.rulesSummary', {
    points: settings.startingPoints,
    normal: settings.normalWinPenalty,
    pairs: settings.sevenPairsPenalty,
    okey: settings.okeyDiscardPenalty,
  });
}

function Stepper({
  label,
  desc,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  label: string;
  desc: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  const { t } = useApp();
  return (
    <div className="setting-row">
      <div className="min-w-0 flex-1">
        <div className="setting-label">{label}</div>
        <div className="setting-desc">{desc}</div>
      </div>
      <div className="flex items-center gap-1.5" role="group" aria-label={label}>
        <button
          type="button"
          aria-label={t('rule.decrease', { label })}
          className="grid h-8 w-8 place-items-center rounded-[10px] border border-[#c9a45c]/28 bg-black/30 text-[#e9dcc8] disabled:opacity-30 active:scale-95"
          disabled={disabled || value <= min}
          onClick={() => onChange(Math.max(min, value - step))}
        >
          <Minus size={14} />
        </button>
        <span
          aria-live="polite"
          className="w-9 text-center text-[15px] font-extrabold text-[#f4ead9] tabular-nums"
        >
          {value}
        </span>
        <button
          type="button"
          aria-label={t('rule.increase', { label })}
          className="grid h-8 w-8 place-items-center rounded-[10px] border border-[#c9a45c]/28 bg-black/30 text-[#e9dcc8] disabled:opacity-30 active:scale-95"
          disabled={disabled || value >= max}
          onClick={() => onChange(Math.min(max, value + step))}
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}

export function MatchRulesEditor({
  value,
  onChange,
  readOnly = false,
  minPlayerCount = 1,
}: {
  value: MatchSettings;
  onChange: (next: MatchSettings) => void;
  readOnly?: boolean;
  minPlayerCount?: number;
}) {
  const { t } = useApp();
  const patch = (partial: Partial<MatchSettings>) => {
    if (readOnly) return;
    onChange({ ...value, ...partial });
  };

  return (
    <div>
      {readOnly && (
        <div className="mb-3 rounded-xl border border-[#c9a45c]/16 bg-black/25 px-3 py-2 text-[11.5px] text-[#a79c8e]">
          {t('rule.readOnly')}
        </div>
      )}
      <div className="eyebrow mb-1.5 mt-1">{t('rule.playerCount')}</div>
      <div className="panel mb-4 rounded-2xl px-4 py-3.5">
        <PlayerCountSelector
          value={value.playerCount}
          onChange={(playerCount) => patch({ playerCount })}
          minPlayerCount={minPlayerCount}
          readOnly={readOnly}
        />
        <p className="mt-1 text-[11px] leading-relaxed text-[#8f8578]">{t('rule.playerCountDesc')}</p>
      </div>
      <div className="eyebrow mb-1.5">{t('settings.gameplayTitle')}</div>
      <div className="panel rounded-2xl px-4">
        <Stepper
          label={t('rule.startingPoints')}
          desc={t('rule.startingPointsDesc')}
          value={value.startingPoints}
          min={SETTINGS_LIMITS.startingPoints.min}
          max={SETTINGS_LIMITS.startingPoints.max}
          step={SETTINGS_LIMITS.startingPoints.step}
          disabled={readOnly}
          onChange={(startingPoints) => patch({ startingPoints })}
        />
        <Stepper
          label={t('rule.normalWinPenalty')}
          desc={t('rule.normalWinPenaltyDesc')}
          value={value.normalWinPenalty}
          min={SETTINGS_LIMITS.normalWinPenalty.min}
          max={SETTINGS_LIMITS.normalWinPenalty.max}
          step={1}
          disabled={readOnly}
          onChange={(normalWinPenalty) => patch({ normalWinPenalty })}
        />
        <Stepper
          label={t('rule.sevenPairsPenalty')}
          desc={t('rule.sevenPairsPenaltyDesc')}
          value={value.sevenPairsPenalty}
          min={SETTINGS_LIMITS.sevenPairsPenalty.min}
          max={SETTINGS_LIMITS.sevenPairsPenalty.max}
          step={1}
          disabled={readOnly}
          onChange={(sevenPairsPenalty) => patch({ sevenPairsPenalty })}
        />
        <Stepper
          label={t('rule.okeyDiscardPenalty')}
          desc={t('rule.okeyDiscardPenaltyDesc')}
          value={value.okeyDiscardPenalty}
          min={SETTINGS_LIMITS.okeyDiscardPenalty.min}
          max={SETTINGS_LIMITS.okeyDiscardPenalty.max}
          step={1}
          disabled={readOnly}
          onChange={(okeyDiscardPenalty) => patch({ okeyDiscardPenalty })}
        />
      </div>

      <div className="eyebrow mb-1.5 mt-5">{t('rule.endCondition')}</div>
      <div className="panel rounded-2xl px-4 py-3.5">
        <div className="segmented !flex w-full !rounded-[14px] !p-1" role="group" aria-label={t('rule.endCondition')}>
          {(
            [
              ['score-zero', t('rule.endZero')],
              ['rounds', t('rule.endRounds')],
              ['either', t('rule.endEither')],
            ] as Array<[EndCondition, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="!flex-1 !h-9 !text-[12.5px]"
              aria-pressed={value.endCondition === key}
              disabled={readOnly}
              onClick={() => patch({ endCondition: key })}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mt-2.5 text-[11.5px] leading-relaxed text-[#a79c8e]">
          {value.endCondition === 'score-zero'
            ? t('rule.endZeroDesc')
            : value.endCondition === 'rounds'
              ? t('rule.endRoundsDesc')
              : t('rule.endEitherDesc')}
        </p>
        {value.endCondition !== 'score-zero' && (
          <div className="mt-2 border-t border-[#c9a45c]/12">
            <Stepper
              label={t('rule.roundLimit')}
              desc={t('rule.roundLimitDesc')}
              value={value.roundLimit}
              min={SETTINGS_LIMITS.roundLimit.min}
              max={SETTINGS_LIMITS.roundLimit.max}
              step={1}
              disabled={readOnly}
              onChange={(roundLimit) => patch({ roundLimit })}
            />
          </div>
        )}
      </div>
      <p className="mt-3 px-1 text-[11px] leading-relaxed text-[#8f8578]">{t('rule.bonusNote')}</p>
    </div>
  );
}
