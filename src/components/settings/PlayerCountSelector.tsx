'use client';

import { Check, Crown } from 'lucide-react';
import { PLAYER_COUNTS, type PlayerCount } from '../../engine/types';
import { useApp } from '../providers/AppProvider';

export function PlayerCountSelector({
  value,
  onChange,
  minPlayerCount = 1,
  readOnly = false,
}: {
  value: PlayerCount;
  onChange: (next: PlayerCount) => void;
  minPlayerCount?: number;
  readOnly?: boolean;
}) {
  const { t, haptic, playSound } = useApp();
  const hints: Record<PlayerCount, string> = {
    2: t('players.hint2'),
    3: t('players.hint3'),
    4: t('players.hint4'),
  };

  return (
    <div>
      <div className="player-count-grid" role="radiogroup" aria-label={t('players.sectionTitle')}>
        {PLAYER_COUNTS.map((count) => {
          const selected = value === count;
          const blocked = readOnly || count < minPlayerCount;
          return (
            <button
              key={count}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={t(count === 2 ? 'players.two' : count === 3 ? 'players.three' : 'players.four')}
              data-testid={`player-count-${count}`}
              disabled={blocked}
              className="player-count-option"
              data-selected={selected ? 'true' : 'false'}
              onClick={() => {
                if (blocked || selected) return;
                haptic(6);
                playSound('tap');
                onChange(count);
              }}
            >
              {count === 4 && (
                <span className="player-count-classic">
                  <Crown size={9} /> {t('players.classic')}
                </span>
              )}
              <span className="player-count-number">{count}</span>
              <span className="player-count-label">
                {count === 2 ? t('players.two') : count === 3 ? t('players.three') : t('players.four')}
              </span>
              {selected && (
                <span className="player-count-check" aria-hidden="true">
                  <Check size={11} strokeWidth={3} />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-2 px-1 text-[11px] leading-relaxed text-[#8f8578]" aria-live="polite">
        {minPlayerCount > 1 && value <= minPlayerCount && !readOnly
          ? t('rule.playerCountLocked', { n: minPlayerCount })
          : hints[value]}
      </p>
    </div>
  );
}

export function playerCountLabel(count: PlayerCount): string {
  return count === 2 ? 'players.two' : count === 3 ? 'players.three' : 'players.four';
}
