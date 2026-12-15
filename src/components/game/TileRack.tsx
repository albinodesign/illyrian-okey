'use client';

import { Fragment, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Lock, Minus, Plus } from 'lucide-react';
import type { Tile, TileFace } from '../../engine/types';
import { OkeyTile, physicalTileLabel } from './Tile';
import { useElementWidth } from '../../lib/hooks';
import { tileHeight } from '../../lib/tileMetrics';
import { TILE_SIZE } from '../../lib/tileMetrics';
import { useApp } from '../providers/AppProvider';

interface DragState {
  pointerId: number;
  tileId: string;
  startX: number;
  startY: number;
  x: number;
  y: number;
  dragging: boolean;
}

interface DragVisual {
  tileId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  overDiscard: boolean;
}

export interface RackEntry {
  tileId: string;
  source: 'stock' | 'discard';
}

export interface TileRackProps {
  tiles: Tile[];
  okey: TileFace;
  selectedId: string | null;
  drawnTileId: string | null;
  lockedTileId: string | null;
  singleRow: boolean;
  groupMode: boolean;
  breakBefore: Set<string>;
  entry: RackEntry | null;
  activeGlow?: boolean;
  canDropTile: (tileId: string) => boolean;
  isPointOverDiscard: (x: number, y: number) => boolean;
  onSelect: (tileId: string) => void;
  onReorder: (orderedIds: string[]) => void;
  onDropDiscard: (tileId: string) => void;
  onDiscardHover: (active: boolean) => void;
  onDragStart?: () => void;
  onToggleBreak: (tileId: string) => boolean;
  onBreakLimit?: () => void;
}

const GROUP_HANDLE = 12;
const GROUP_HANDLE_EXTRA = 6;

export function TileRack({
  tiles,
  okey,
  selectedId,
  drawnTileId,
  lockedTileId,
  singleRow,
  groupMode,
  breakBefore,
  entry,
  activeGlow = false,
  canDropTile,
  isPointOverDiscard,
  onSelect,
  onReorder,
  onDropDiscard,
  onDiscardHover,
  onDragStart,
  onToggleBreak,
  onBreakLimit,
}: TileRackProps) {
  const { t, haptic, reducedMotion } = useApp();
  const [rackRef, width] = useElementWidth<HTMLDivElement>();
  const [dragVisual, setDragVisual] = useState<DragVisual | null>(null);

  const dragRef = useRef<DragState | null>(null);
  const overRef = useRef(false);
  const suppressClickRef = useRef(false);

  const latest = useRef({
    tiles,
    singleRow,
    canDropTile,
    isPointOverDiscard,
    onReorder,
    onDropDiscard,
    onDiscardHover,
    onDragStart,
    haptic,
  });
  latest.current = {
    tiles,
    singleRow,
    canDropTile,
    isPointOverDiscard,
    onReorder,
    onDropDiscard,
    onDiscardHover,
    onDragStart,
    haptic,
  };

  const safeWidth = width > 0 ? width : 360;
  const baseGap = safeWidth < 340 ? TILE_SIZE.rackGapNarrow : TILE_SIZE.rackGapWide;
  const shelfPaddingX = 6;
  const available = safeWidth - shelfPaddingX * 2;
  const columns = singleRow ? TILE_SIZE.rackColumnsLandscape : TILE_SIZE.rackColumnsPortrait;

  const rows = useMemo(() => {
    if (singleRow) return [tiles];
    const firstCount = Math.ceil(tiles.length / 2);
    return [tiles.slice(0, firstCount), tiles.slice(firstCount)].filter((row) => row.length > 0);
  }, [tiles, singleRow]);

  // Row overhead for spacing / group handles so the tile width always fits the shelf.
  let maxOverhead = 0;
  for (const row of rows) {
    let breaksInRow = 0;
    for (let j = 1; j < row.length; j++) {
      if (breakBefore.has(row[j]!.id)) breaksInRow += 1;
    }
    const boundaries = Math.max(0, row.length - 1);
    const overhead = groupMode
      ? boundaries * GROUP_HANDLE + breaksInRow * GROUP_HANDLE_EXTRA
      : boundaries * baseGap + breaksInRow * TILE_SIZE.groupBreakGap;
    if (overhead > maxOverhead) maxOverhead = overhead;
  }
  const maxTile = singleRow ? TILE_SIZE.rackMaxLandscape : TILE_SIZE.rackMaxPortrait;
  const tileW = Math.max(TILE_SIZE.rackMin, Math.min(maxTile, (available - maxOverhead) / columns));
  const tileH = tileHeight(tileW);
  const layoutRef = useRef({ tileW, tileH });
  layoutRef.current = { tileW, tileH };

  useEffect(() => {
    const handleMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      const current = latest.current;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;

      if (!drag.dragging) {
        if (Math.hypot(dx, dy) < 8) return;
        drag.dragging = true;
        suppressClickRef.current = true;
        current.onDragStart?.();
        current.haptic(8);
      }
      if (event.cancelable) event.preventDefault();
      drag.x = event.clientX;
      drag.y = event.clientY;

      const over = current.canDropTile(drag.tileId) && current.isPointOverDiscard(event.clientX, event.clientY);
      if (over !== overRef.current) {
        overRef.current = over;
        current.onDiscardHover(over);
        if (over) current.haptic(10);
      }

      setDragVisual({
        tileId: drag.tileId,
        x: event.clientX,
        y: event.clientY,
        width: layoutRef.current.tileW,
        height: layoutRef.current.tileH,
        overDiscard: over,
      });

      if (!over) {
        const under = document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null;
        const targetEl = under?.closest<HTMLElement>('[data-tile-id]');
        const targetId = targetEl?.dataset.tileId;
        if (targetEl && targetId && targetId !== drag.tileId) {
          const order = current.tiles.map((tile) => tile.id);
          const fromIndex = order.indexOf(drag.tileId);
          const targetIndexRaw = order.indexOf(targetId);
          if (fromIndex === -1 || targetIndexRaw === -1) return;
          const rect = targetEl.getBoundingClientRect();
          const after = event.clientX > rect.left + rect.width / 2;
          const without = order.filter((id) => id !== drag.tileId);
          const targetIndex = without.indexOf(targetId);
          const insertAt = targetIndex + (after ? 1 : 0);
          if (insertAt !== fromIndex) {
            const next = without.slice();
            next.splice(insertAt, 0, drag.tileId);
            if (next.join('|') !== order.join('|')) {
              current.onReorder(next);
              current.haptic(4);
            }
          }
        }
      }
    };

    const finish = (event: PointerEvent, allowDrop: boolean) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      const wasDragging = drag.dragging;
      const over = overRef.current;
      const current = latest.current;
      dragRef.current = null;
      overRef.current = false;
      setDragVisual(null);
      current.onDiscardHover(false);
      if (wasDragging) {
        if (allowDrop && over && current.canDropTile(drag.tileId)) {
          current.onDropDiscard(drag.tileId);
        }
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 80);
      }
    };

    const handleUp = (event: PointerEvent) => finish(event, true);
    const handleCancel = (event: PointerEvent) => finish(event, false);
    window.addEventListener('pointermove', handleMove, { passive: false });
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
    };
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, tile: Tile) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (dragRef.current) return;
    suppressClickRef.current = false;
    overRef.current = false;
    dragRef.current = {
      pointerId: event.pointerId,
      tileId: tile.id,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      dragging: false,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // pointer capture is best-effort (older Safari)
    }
  };

  const focusSibling = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const delta =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;
    if (delta === 0) return;
    event.preventDefault();
    const container = event.currentTarget.closest('.tile-rack');
    const buttons = Array.from(container?.querySelectorAll<HTMLButtonElement>('.rack-tile-btn') ?? []);
    const index = buttons.indexOf(event.currentTarget);
    if (index === -1 || buttons.length === 0) return;
    buttons[(index + delta + buttons.length) % buttons.length]?.focus();
  };

  const ghostTile = dragVisual ? tiles.find((tile) => tile.id === dragVisual.tileId) : null;
  const useEntryAnimation = Boolean(entry) && !reducedMotion;

  return (
    <div className="tile-rack" ref={rackRef} role="group" aria-label={t('game.ownTilesAria', { n: tiles.length })}>
      <div className="rack-shell" data-active={activeGlow ? 'true' : 'false'} data-group-mode={groupMode ? 'true' : 'false'}>
        {rows.map((row, rowIndex) => (
          <div key={rowIndex} className="rack-shelf">
            <div className="rack-shelf-tiles">
              {row.map((tile, j) => {
                const selected = selectedId === tile.id;
                const isNew = drawnTileId === tile.id;
                const isLocked = lockedTileId === tile.id;
                const isDragging = dragVisual?.tileId === tile.id;
                const isBreak = j > 0 && breakBefore.has(tile.id);
                const gapBefore = j === 0 ? 0 : baseGap + (isBreak ? TILE_SIZE.groupBreakGap : 0);
                const handleWidth = GROUP_HANDLE + (isBreak ? GROUP_HANDLE_EXTRA : 0);
                let label = physicalTileLabel(tile, okey, t);
                if (isNew) label += `, ${t('game.tileNew')}`;
                if (isLocked) label += `, ${t('game.tileLocked')}`;
                const animateIn = useEntryAnimation && entry?.tileId === tile.id;
                return (
                  <Fragment key={tile.id}>
                    {j > 0 && groupMode && (
                      <button
                        type="button"
                        className="group-handle"
                        data-active={isBreak ? 'true' : 'false'}
                        style={{ width: handleWidth }}
                        aria-label={
                          isBreak
                            ? t('game.removeGroupBreak', { tile: physicalTileLabel(tile, okey, t) })
                            : t('game.addGroupBreak', { tile: physicalTileLabel(tile, okey, t) })
                        }
                        aria-pressed={isBreak}
                        onClick={() => {
                          haptic(6);
                          const ok = onToggleBreak(tile.id);
                          if (!ok) onBreakLimit?.();
                        }}
                      >
                        <span className="group-handle-dot">{isBreak ? <Minus size={10} strokeWidth={3} /> : <Plus size={10} strokeWidth={3} />}</span>
                      </button>
                    )}
                    <motion.div
                      layout
                      transition={{ type: 'spring', stiffness: 560, damping: 40, mass: 0.7 }}
                      initial={
                        animateIn
                          ? {
                              opacity: 0,
                              y: entry?.source === 'discard' ? -64 : -78,
                              x: entry?.source === 'discard' ? 56 : 0,
                              scale: 0.84,
                              rotate: entry?.source === 'discard' ? 8 : -4,
                            }
                          : false
                      }
                      animate={{ opacity: 1, y: 0, x: 0, scale: 1, rotate: 0 }}
                      style={{
                        width: tileW,
                        height: tileH,
                        position: 'relative',
                        zIndex: selected ? 8 : 2,
                        flex: '0 0 auto',
                        marginLeft: j === 0 ? 0 : groupMode ? 0 : gapBefore,
                      }}
                    >
                      <button
                        type="button"
                        className="rack-tile-btn"
                        data-tile-id={tile.id}
                        data-color={tile.kind === 'number' ? tile.color : 'false-joker'}
                        data-number={tile.kind === 'number' ? tile.number : undefined}
                        data-selected={selected ? 'true' : 'false'}
                        data-dragging={isDragging ? 'true' : 'false'}
                        data-new={isNew ? 'true' : 'false'}
                        aria-pressed={selected}
                        aria-label={label}
                        onClick={(event) => {
                          if (suppressClickRef.current) {
                            event.preventDefault();
                            return;
                          }
                          onSelect(tile.id);
                        }}
                        onPointerDown={(event) => onPointerDown(event, tile)}
                        onKeyDown={focusSibling}
                        onContextMenu={(event) => event.preventDefault()}
                      >
                        <OkeyTile tile={tile} okey={okey} width={tileW} />
                        {isLocked && (
                          <span className="rack-tile-lock" aria-hidden="true">
                            <Lock size={9} strokeWidth={2.6} />
                          </span>
                        )}
                      </button>
                    </motion.div>
                  </Fragment>
                );
              })}
            </div>
            <span className="rack-shelf-lip" aria-hidden="true" />
          </div>
        ))}
      </div>

      {dragVisual &&
        ghostTile &&
        createPortal(
          <div
            className="tile-drag-ghost"
            style={{
              left: dragVisual.x - dragVisual.width / 2,
              top: dragVisual.y - dragVisual.height / 2,
              transform: `rotate(${dragVisual.overDiscard ? -2 : -3}deg) scale(${dragVisual.overDiscard ? 0.86 : 1.07})`,
              opacity: dragVisual.overDiscard ? 0.82 : 1,
            }}
          >
            <OkeyTile tile={ghostTile} okey={okey} width={dragVisual.width} />
          </div>,
          document.body,
        )}
    </div>
  );
}
