'use client';

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Lock, Minus, Plus } from 'lucide-react';
import type { Tile, TileFace } from '../../engine/types';
import { OkeyTile, physicalTileLabel } from './Tile';
import { useElementWidth, useViewportHeight } from '../../lib/hooks';
import {
  applyDrop,
  computeRackGeometry,
  dropIntentKey,
  groupBoundaries,
  resolveDropIntent,
  rowColOf,
  slotOf,
  type RackDropIntent,
  type RackOrientation,
  type RackSlots,
} from '../../lib/rackGrid';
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
  slots: RackSlots;
  orientation: RackOrientation;
  okey: TileFace;
  selectedId: string | null;
  drawnTileId: string | null;
  lockedTileId: string | null;
  groupMode: boolean;
  entry: RackEntry | null;
  activeGlow?: boolean;
  canDropTile: (tileId: string) => boolean;
  isPointOverDiscard: (x: number, y: number) => boolean;
  onSelect: (tileId: string) => void;
  onSlotsChange: (slots: RackSlots) => void;
  onDropDiscard: (tileId: string) => void;
  onDiscardHover: (active: boolean) => void;
  onDragStart?: () => void;
  onToggleBreak: (tileId: string) => boolean;
  onBreakLimit?: () => void;
}

const HANDLE_SIZE = 22;

export function TileRack({
  tiles,
  slots,
  orientation,
  okey,
  selectedId,
  drawnTileId,
  lockedTileId,
  groupMode,
  entry,
  activeGlow = false,
  canDropTile,
  isPointOverDiscard,
  onSelect,
  onSlotsChange,
  onDropDiscard,
  onDiscardHover,
  onDragStart,
  onToggleBreak,
  onBreakLimit,
}: TileRackProps) {
  const { t, haptic, reducedMotion } = useApp();
  const [scrollRef, containerWidth] = useElementWidth<HTMLDivElement>();
  const viewportHeight = useViewportHeight();
  const geometry = useMemo(
    () => computeRackGeometry({ orientation, containerWidth, viewportHeight }),
    [orientation, containerWidth, viewportHeight],
  );
  const gridRef = useRef<HTMLDivElement | null>(null);

  const [dragVisual, setDragVisual] = useState<DragVisual | null>(null);
  const [dropIntent, setDropIntentState] = useState<RackDropIntent | null>(null);
  const dropIntentRef = useRef<RackDropIntent | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const overRef = useRef(false);
  const suppressClickRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  const latest = useRef({
    tiles,
    slots,
    geometry,
    canDropTile,
    isPointOverDiscard,
    onSlotsChange,
    onDropDiscard,
    onDiscardHover,
    onDragStart,
    haptic,
  });
  latest.current = {
    tiles,
    slots,
    geometry,
    canDropTile,
    isPointOverDiscard,
    onSlotsChange,
    onDropDiscard,
    onDiscardHover,
    onDragStart,
    haptic,
  };

  const setDropIntent = useCallback((intent: RackDropIntent | null) => {
    dropIntentRef.current = intent;
    setDropIntentState(intent);
  }, []);

  useEffect(() => {
    const resolveTarget = (clientX: number, clientY: number, tileId: string, overDiscard: boolean) => {
      if (overDiscard) {
        if (dropIntentRef.current !== null) setDropIntent(null);
        return;
      }
      const current = latest.current;
      const grid = gridRef.current;
      const sourceIndex = current.slots.indexOf(tileId);
      if (!grid || sourceIndex < 0) {
        if (dropIntentRef.current !== null) setDropIntent(null);
        return;
      }
      const rect = grid.getBoundingClientRect();
      const g = current.geometry;
      const intent = resolveDropIntent(clientX - rect.left, clientY - rect.top, current.slots, sourceIndex, {
        tileW: g.tileW,
        tileH: g.tileH,
        pitchX: g.pitchX,
        rowStride: g.rowStride,
        cols: g.cols,
      });
      if (dropIntentKey(dropIntentRef.current) === dropIntentKey(intent)) return;
      setDropIntent(intent);
      if (intent) current.haptic(4);
    };

    const stopAutoScroll = () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };

    const startAutoScroll = () => {
      if (rafRef.current !== null) return;
      const step = () => {
        rafRef.current = null;
        const drag = dragRef.current;
        if (!drag || !drag.dragging) return;
        const scroller = scrollRef.current;
        if (!overRef.current && scroller && scroller.scrollWidth > scroller.clientWidth + 1) {
          const rect = scroller.getBoundingClientRect();
          const edge = Math.min(52, rect.width * 0.18);
          let delta = 0;
          if (drag.x < rect.left + edge) delta = -Math.ceil((rect.left + edge - drag.x) / 3.2);
          else if (drag.x > rect.right - edge) delta = Math.ceil((drag.x - (rect.right - edge)) / 3.2);
          if (delta !== 0) {
            const max = scroller.scrollWidth - scroller.clientWidth;
            const before = scroller.scrollLeft;
            const next = Math.max(0, Math.min(max, before + Math.max(-16, Math.min(16, delta))));
            if (next !== before) {
              scroller.scrollLeft = next;
              resolveTarget(drag.x, drag.y, drag.tileId, false);
            }
          }
        }
        if (dragRef.current?.dragging) rafRef.current = window.requestAnimationFrame(step);
      };
      rafRef.current = window.requestAnimationFrame(step);
    };

    const handleMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.dragging) {
        if (Math.hypot(dx, dy) < 8) return;
        drag.dragging = true;
        suppressClickRef.current = true;
        latest.current.onDragStart?.();
        latest.current.haptic(8);
        startAutoScroll();
      }
      if (event.cancelable) event.preventDefault();
      drag.x = event.clientX;
      drag.y = event.clientY;

      const current = latest.current;
      const over = current.canDropTile(drag.tileId) && current.isPointOverDiscard(event.clientX, event.clientY);
      if (over !== overRef.current) {
        overRef.current = over;
        current.onDiscardHover(over);
        if (over) current.haptic(10);
      }
      const g = current.geometry;
      setDragVisual({
        tileId: drag.tileId,
        x: event.clientX,
        y: event.clientY,
        width: g.tileW,
        height: g.tileH,
        overDiscard: over,
      });
      resolveTarget(event.clientX, event.clientY, drag.tileId, over);
    };

    const finish = (event: PointerEvent, allowDrop: boolean) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      const wasDragging = drag.dragging;
      const over = overRef.current;
      const intent = dropIntentRef.current;
      const current = latest.current;
      const tileId = drag.tileId;
      dragRef.current = null;
      overRef.current = false;
      stopAutoScroll();
      setDropIntent(null);
      setDragVisual(null);
      current.onDiscardHover(false);
      if (wasDragging) {
        if (allowDrop && over && current.canDropTile(tileId)) {
          current.onDropDiscard(tileId);
        } else if (allowDrop && intent) {
          const sourceIndex = current.slots.indexOf(tileId);
          if (sourceIndex >= 0) {
            const next = applyDrop(current.slots, sourceIndex, intent, current.geometry.cols);
            if (next !== current.slots) {
              current.onSlotsChange(next);
              current.haptic(8);
            }
          }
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
      stopAutoScroll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // In portrait the 12-column board is wider than the viewport: when a fresh
  // tile lands off-screen, bring just enough of it into view, once.
  const lastScrolledDrawnRef = useRef<string | null>(null);
  useEffect(() => {
    if (!drawnTileId) {
      lastScrolledDrawnRef.current = null;
      return;
    }
    if (orientation !== 'portrait') return;
    if (lastScrolledDrawnRef.current === drawnTileId) return;
    const cell = slotOf(slots, drawnTileId);
    if (!cell) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    lastScrolledDrawnRef.current = drawnTileId;
    if (scroller.scrollWidth <= scroller.clientWidth + 1) return;
    const left = geometry.gridLeft + cell.col * geometry.pitchX;
    const right = left + geometry.tileW;
    const viewLeft = scroller.scrollLeft;
    const viewRight = viewLeft + scroller.clientWidth;
    if (left >= viewLeft && right <= viewRight) return;
    const max = scroller.scrollWidth - scroller.clientWidth;
    let target = viewLeft;
    if (right > viewRight) target = right - scroller.clientWidth + geometry.shelfPadX;
    if (left < viewLeft) target = left - geometry.shelfPadX;
    target = Math.max(0, Math.min(max, target));
    if (Math.abs(target - viewLeft) > 1) {
      scroller.scrollTo({ left: target, behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }, [drawnTileId, orientation, slots, geometry, scrollRef, reducedMotion]);

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, tile: Tile) => {
    if (groupMode) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (dragRef.current) return;
    if (!latest.current.slots.includes(tile.id)) return;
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

  const tilesById = useMemo(() => new Map(tiles.map((tile) => [tile.id, tile])), [tiles]);
  const placedTiles = useMemo(() => {
    const list: Array<{ tile: Tile; row: number; col: number; index: number }> = [];
    slots.forEach((id, index) => {
      if (typeof id !== 'string') return;
      const tile = tilesById.get(id);
      if (!tile) return;
      const { row, col } = rowColOf(index, geometry.cols);
      list.push({ tile, row, col, index });
    });
    return list;
  }, [slots, tilesById, geometry.cols]);

  const boundaries = useMemo(
    () => (groupMode ? groupBoundaries(slots, geometry.cols) : []),
    [groupMode, slots, geometry.cols],
  );
  const ghostTile = dragVisual ? tilesById.get(dragVisual.tileId) ?? null : null;
  const useEntryAnimation = Boolean(entry) && !reducedMotion;
  const pitch = geometry.pitchX;
  const rowStride = geometry.rowStride;

  return (
    <div className="tile-rack" role="group" aria-label={t('game.ownTilesAria', { n: tiles.length })}>
      <div
        className="rack-shell"
        data-active={activeGlow ? 'true' : 'false'}
        data-group-mode={groupMode ? 'true' : 'false'}
        data-orientation={orientation}
      >
        <div
          className="rack-scroll"
          ref={scrollRef}
          data-orientation={orientation}
          data-scrollable={containerWidth > 0 && geometry.boardW > containerWidth + 1 ? 'true' : 'false'}
        >
          <div className="rack-board" style={{ width: geometry.boardW, height: geometry.boardH }}>
            {Array.from({ length: geometry.rows }, (_, row) => {
              const shelfTop = geometry.topPad + row * geometry.shelfStride;
              return (
                <Fragment key={`shelf-${row}`}>
                  <div
                    className="rack-shelf"
                    aria-hidden="true"
                    data-row={row}
                    style={{
                      top: shelfTop,
                      left: 0,
                      width: geometry.boardW,
                      height: geometry.shelfH,
                    }}
                  />
                  <span
                    className="rack-shelf-lip"
                    aria-hidden="true"
                    style={{
                      top: shelfTop + geometry.shelfH - geometry.lipH,
                      left: 2,
                      width: Math.max(0, geometry.boardW - 4),
                      height: geometry.lipH,
                    }}
                  />
                </Fragment>
              );
            })}

            <div
              className="rack-grid"
              ref={gridRef}
              data-orientation={orientation}
              data-cols={geometry.cols}
              data-rows={geometry.rows}
              data-dragging={dragVisual ? 'true' : 'false'}
              data-group-mode={groupMode ? 'true' : 'false'}
              style={{
                left: geometry.gridLeft,
                top: geometry.gridTop,
                width: geometry.gridW,
                height: geometry.gridH,
              }}
            >
              {slots.map((_, index) => {
                const { row, col } = rowColOf(index, geometry.cols);
                let drop = '';
                if (dropIntent && dropIntent.index === index) {
                  drop = dropIntent.kind === 'move' ? 'target' : dropIntent.kind === 'swap' ? 'swap' : 'insert';
                }
                return (
                  <div
                    key={`slot-${index}`}
                    className="rack-slot"
                    aria-hidden="true"
                    data-slot-index={index}
                    data-row={row}
                    data-col={col}
                    data-occupied={slots[index] !== null ? 'true' : 'false'}
                    data-drop={drop || undefined}
                    style={{
                      left: col * pitch,
                      top: row * rowStride,
                      width: geometry.tileW,
                      height: geometry.tileH,
                      borderRadius: Math.max(4, geometry.tileW * 0.17),
                    }}
                  />
                );
              })}

              {placedTiles.map(({ tile, row, col, index }) => {
                const selected = selectedId === tile.id;
                const isNew = drawnTileId === tile.id;
                const isLocked = lockedTileId === tile.id;
                const isDragging = dragVisual?.tileId === tile.id;
                let label = physicalTileLabel(tile, okey, t);
                if (isNew) label += `, ${t('game.tileNew')}`;
                if (isLocked) label += `, ${t('game.tileLocked')}`;
                const animateIn = useEntryAnimation && entry?.tileId === tile.id;
                const targetX = col * pitch;
                const targetY = row * rowStride;
                const initial = animateIn && entry
                  ? {
                      opacity: 0,
                      x: targetX,
                      y: targetY + (entry.source === 'discard' ? -48 : -72),
                      scale: 0.86,
                    }
                  : false;
                return (
                  <motion.div
                    key={`${tile.id}:${geometry.tileW}`}
                    className="rack-tile-wrap"
                    data-tile-id={tile.id}
                    data-row={row}
                    data-col={col}
                    data-slot-index={index}
                    initial={initial}
                    animate={{ opacity: 1, x: targetX, y: targetY, scale: 1 }}
                    transition={
                      reducedMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 560, damping: 40, mass: 0.7 }
                    }
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: 0,
                      width: geometry.tileW,
                      height: geometry.tileH,
                      zIndex: selected ? 9 : isDragging ? 8 : 3,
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
                      data-row={row}
                      data-col={col}
                      data-slot-index={index}
                      aria-pressed={selected}
                      aria-label={label}
                      draggable={false}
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
                      <OkeyTile tile={tile} okey={okey} width={geometry.tileW} />
                      {isLocked && (
                        <span className="rack-tile-lock" aria-hidden="true">
                          <Lock size={9} strokeWidth={2.6} />
                        </span>
                      )}
                    </button>
                  </motion.div>
                );
              })}

              {boundaries.map((boundary) => {
                const tile = tilesById.get(boundary.tileId);
                if (!tile) return null;
                const prevRight = boundary.prevCol * pitch + geometry.tileW;
                const currentLeft = boundary.col * pitch;
                const centerX = (prevRight + currentLeft) / 2;
                const centerY = boundary.row * rowStride + geometry.tileH / 2;
                const tileLabel = physicalTileLabel(tile, okey, t);
                const aria = boundary.hasGap
                  ? t('game.removeGroupBreak', { tile: tileLabel })
                  : t('game.addGroupBreak', { tile: tileLabel });
                return (
                  <button
                    key={`group-${boundary.tileId}`}
                    type="button"
                    className="group-handle rack-group-handle"
                    data-active={boundary.hasGap ? 'true' : 'false'}
                    data-row={boundary.row}
                    data-col={boundary.col}
                    aria-pressed={boundary.hasGap}
                    aria-label={aria}
                    style={{
                      left: centerX,
                      top: centerY,
                      width: HANDLE_SIZE,
                      height: HANDLE_SIZE,
                    }}
                    onClick={(event) => {
                      event.stopPropagation();
                      haptic(6);
                      const ok = onToggleBreak(boundary.tileId);
                      if (!ok) onBreakLimit?.();
                    }}
                  >
                    <span className="group-handle-dot">
                      {boundary.hasGap ? (
                        <Minus size={10} strokeWidth={3} />
                      ) : (
                        <Plus size={10} strokeWidth={3} />
                      )}
                    </span>
                  </button>
                );
              })}

              {dropIntent?.kind === 'insert' && (
                <div
                  className="rack-insert-caret"
                  data-testid="rack-insert-caret"
                  aria-hidden="true"
                  style={{
                    left: dropIntent.boundary * pitch - geometry.gap / 2 - 2,
                    top: dropIntent.row * rowStride,
                    height: geometry.tileH,
                  }}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {dragVisual &&
        ghostTile &&
        createPortal(
          <div
            className="tile-drag-ghost"
            style={{
              left: dragVisual.x - dragVisual.width / 2,
              top: dragVisual.y - dragVisual.height / 2,
              transform: `rotate(${dragVisual.overDiscard ? -2 : -3}deg) scale(${dragVisual.overDiscard ? 0.86 : 1.06})`,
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
