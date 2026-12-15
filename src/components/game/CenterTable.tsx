'use client';

import type { RefObject } from 'react';
import { motion } from 'motion/react';
import { Minus } from 'lucide-react';
import type { RoundView } from '../../shared/protocol';
import { TILE_SIZE } from '../../lib/tileMetrics';
import { useApp } from '../providers/AppProvider';
import { OkeyTile, OkeyTileBack, faceTile } from './Tile';

const STOCK_BACK_WIDTH = 38;
const PILE_TILE_WIDTH = TILE_SIZE.tablePile;
const SLOT_TILE_WIDTH = TILE_SIZE.tableSlot;

export function CenterTable({
  round,
  canDraw,
  canTake,
  canDiscard,
  discardReady,
  onDraw,
  onTake,
  discardDropRef,
  dropActive,
}: {
  round: RoundView;
  canDraw: boolean;
  canTake: boolean;
  canDiscard: boolean;
  discardReady: boolean;
  onDraw: () => void;
  onTake: () => void;
  discardDropRef: RefObject<HTMLButtonElement | null>;
  dropActive: boolean;
}) {
  const { t, reducedMotion } = useApp();
  const topDiscard = round.discards.length > 0 ? round.discards[round.discards.length - 1]! : null;
  const okeyTile = faceTile(round.okey, 'okey');

  return (
    <div
      className="table-felt"
      data-drop={dropActive ? 'true' : 'false'}
      data-discard-ready={canDiscard ? 'true' : 'false'}
      data-selected={discardReady ? 'true' : 'false'}
    >
      {dropActive && <div className="table-drop-hint">{t('game.dropToDiscard')}</div>}

      <div className="table-top-row">
        <div className="table-slot" data-kind="indicator">
          <OkeyTile tile={round.indicator} width={SLOT_TILE_WIDTH} />
          <span className="table-slot-label">{t('game.indicator')}</span>
        </div>
        <div className="table-slot" data-kind="okey">
          <OkeyTile tile={okeyTile} okey={round.okey} forceWild width={SLOT_TILE_WIDTH} />
          <span className="table-slot-label">{t('game.okey')}</span>
        </div>
      </div>

      <div className="table-piles-row">
        <button
          type="button"
          className="pile-btn"
          data-actionable={canDraw ? 'true' : 'false'}
          aria-label={`${t('game.drawPileAria')} (${round.stockCount})`}
          disabled={!canDraw}
          onClick={onDraw}
        >
          <span className="pile-card">
            {round.stockCount > 0 ? (
              <>
                <span className="absolute" style={{ left: 6, bottom: 9, transform: 'rotate(-8deg)', opacity: 0.78 }}>
                  <OkeyTileBack width={STOCK_BACK_WIDTH} />
                </span>
                <span className="absolute" style={{ left: 4, bottom: 5, transform: 'rotate(5deg)', opacity: 0.92 }}>
                  <OkeyTileBack width={STOCK_BACK_WIDTH} />
                </span>
                <span className="absolute" style={{ left: 1, bottom: 1 }}>
                  <OkeyTileBack width={STOCK_BACK_WIDTH} />
                </span>
                <span className="pile-count">{round.stockCount}</span>
              </>
            ) : (
              <span className="pile-empty">
                <Minus size={16} />
              </span>
            )}
          </span>
          <span className="pile-label">
            {t('game.stock')}
            {canDraw && <span className="pile-cta">{t('game.ctaDraw')}</span>}
          </span>
        </button>

        <span className="table-center-mark" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 22 22" fill="none">
            <path d="M11 2 20 11 11 20 2 11Z" stroke="currentColor" strokeWidth="1" />
            <path d="M11 7 15 11 11 15 7 11Z" fill="currentColor" />
          </svg>
        </span>

        <button
          ref={discardDropRef}
          type="button"
          className="pile-btn"
          data-actionable={canTake ? 'true' : 'false'}
          data-discard-ready={canDiscard ? 'true' : 'false'}
          aria-label={
            topDiscard
              ? `${t('game.takePileAria')} (${Math.max(0, round.discards.length - 1)} under)`
              : t('game.discardPile')
          }
          disabled={!canTake}
          onClick={onTake}
        >
          <span className="pile-card">
            {topDiscard ? (
              <>
                <span
                  className="absolute rounded-[10px] border border-[#c9a45c]/25 bg-[#1a1412]"
                  style={{ width: 40, height: 57, transform: 'translate(-4px, 3px) rotate(-5deg)' }}
                />
                <span
                  className="absolute rounded-[10px] border border-[#c9a45c]/30 bg-[#211917]"
                  style={{ width: 40, height: 57, transform: 'translate(3px, 2px) rotate(5deg)' }}
                />
                <motion.span
                  key={topDiscard.tile.id}
                  className="relative block"
                  style={{ transform: 'rotate(-2deg)' }}
                  initial={reducedMotion ? false : { opacity: 0, y: -14, scale: 0.86 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 460, damping: 30, mass: 0.7 }}
                >
                  <OkeyTile tile={topDiscard.tile} okey={round.okey} width={PILE_TILE_WIDTH} />
                </motion.span>
                {round.discards.length > 1 && <span className="pile-count">{round.discards.length}</span>}
              </>
            ) : (
              <span className="pile-empty">
                <Minus size={16} />
              </span>
            )}
          </span>
          <span className="pile-label">
            {t('game.discardPile')}
            {canTake && <span className="pile-cta">{t('game.ctaTake')}</span>}
          </span>
        </button>
      </div>
    </div>
  );
}
