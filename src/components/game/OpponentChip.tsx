'use client';

import { WifiOff } from 'lucide-react';
import type { PublicPlayer } from '../../shared/protocol';
import { Avatar } from '../ui/Avatar';
import { useApp } from '../providers/AppProvider';

function MiniTileIcon({ size = 11 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="3.2" y="2.4" width="7.6" height="10.8" rx="2" transform="rotate(8 7 8)" stroke="currentColor" strokeWidth="1.2" opacity="0.55" />
      <rect x="4.6" y="2.2" width="7.6" height="11" rx="2" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8.4 5.4 10.7 7.8 8.4 10.2 6.1 7.8Z" fill="currentColor" />
    </svg>
  );
}

export function OpponentChip({
  player,
  side,
  active,
  tileCount,
}: {
  player: PublicPlayer;
  side: 'across' | 'side';
  active: boolean;
  tileCount: number;
}) {
  const { t } = useApp();
  const offline = !player.connected;

  return (
    <div
      className="opp-chip"
      data-side={side}
      data-active={active ? 'true' : 'false'}
      data-offline={offline ? 'true' : 'false'}
      role="group"
      aria-label={t('game.opponentAria', { name: player.name, tiles: tileCount, points: player.score })}
    >
      <Avatar avatarId={player.avatarId} size={side === 'across' ? 30 : 34} />

      {side === 'across' ? (
        <>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="opp-name">{player.name}</span>
              {active && !offline && (
                <span className="turn-pill">
                  <span className="turn-dot" />
                  {t('game.turnPill')}
                </span>
              )}
              {offline && (
                <span className="offline-pill">
                  <WifiOff size={9} /> {t('game.offlinePill')}
                </span>
              )}
            </div>
            <div className="mt-[3px] flex items-center gap-2.5">
              <span className="stat-chip">
                <MiniTileIcon /> <strong>{tileCount}</strong>
              </span>
              <span className="stat-chip">
                <strong>{player.score}</strong> {t('common.pts')}
              </span>
            </div>
          </div>
        </>
      ) : (
        <>
          <span className="opp-name">{player.name}</span>
          <span className="stat-chip">
            <MiniTileIcon size={10} /> <strong>{tileCount}</strong>
          </span>
          <div className="flex h-[12px] items-center justify-center">
            {active && !offline ? (
              <span className="turn-pill">
                <span className="turn-dot" />
                {t('game.turnPill')}
              </span>
            ) : offline ? (
              <span className="offline-pill">
                <WifiOff size={9} /> {t('game.offlinePill')}
              </span>
            ) : (
              <span className="stat-chip !text-[9px]">
                <strong className="!text-[#a79c8e]">{player.score}</strong>&nbsp;{t('common.pts')}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
