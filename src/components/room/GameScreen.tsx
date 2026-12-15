'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownToLine,
  BetweenHorizontalEnd,
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  Hand,
  Hash,
  LogOut,
  Menu as MenuIcon,
  Palette,
  Settings,
  WifiOff,
} from 'lucide-react';
import type { AckResult, ClientToServerEvents, RoomView } from '../../shared/protocol';
import { useApp } from '../providers/AppProvider';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog, Sheet } from '../ui/Sheet';
import { SettingsPanel } from '../settings/SettingsPanel';
import { QuickRules } from '../rules/Rules';
import { OpponentChip } from '../game/OpponentChip';
import { CenterTable } from '../game/CenterTable';
import { TileRack, type RackEntry } from '../game/TileRack';
import { MatchResultsOverlay, RoundResultsOverlay } from '../game/Results';
import { physicalTileLabel } from '../game/Tile';
import { useCountdown, useMediaQuery } from '../../lib/hooks';
import { useRackOrder } from '../../lib/useRackOrder';
import { gameSocket, newActionId } from '../../lib/socket';
import { errorMessageKey } from '../../lib/i18n';
import { copyText, formatCountdown, inviteUrlFor, isWild } from '../../lib/ui';

type ActionKind = 'draw' | 'take' | 'discard' | 'pass' | 'next' | 'playAgain' | 'leave' | null;

export function GameScreen({
  view,
  onLeave,
}: {
  view: RoomView;
  onLeave: () => Promise<boolean>;
}) {
  const { t, prefs, connection, toast, playSound, haptic } = useApp();
  const round = view.round;
  const youSeat = view.youSeat;
  const playerCount = view.settings.playerCount;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<ActionKind>(null);
  const actionBusyRef = useRef<ActionKind>(null);
  const [dropActive, setDropActive] = useState(false);
  const [groupMode, setGroupMode] = useState(false);
  const [rackEntry, setRackEntry] = useState<RackEntry | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const discardDropRef = useRef<HTMLButtonElement | null>(null);
  const landscape = useMediaQuery('(orientation: landscape) and (max-height: 600px)');

  const hand = round?.hand ?? [];
  const okey = round?.okey ?? { color: 'red' as const, number: 1 };

  const {
    mode: sortMode,
    setMode: setSortMode,
    reorderTo,
    orderedTiles,
    breakBefore,
    toggleBreakBefore,
  } = useRackOrder({
    roomCode: view.code,
    roundNumber: round?.roundNumber ?? 1,
    seat: youSeat,
    hand,
    okey,
    defaultMode: prefs.sortMode,
  });

  const playersBySeat = useMemo(() => new Map(view.players.map((p) => [p.seat, p])), [view.players]);
  const me = playersBySeat.get(youSeat);

  const secondsLeft = useCountdown(
    round && round.phase !== 'round-over' && view.phase === 'active' ? round.turnDeadline : null,
  );

  const isHost = view.hostSeat === youSeat;
  const overlayRound = view.phase === 'active' && round?.phase === 'round-over' && view.lastRound ? view.lastRound : null;
  const overlayMatch = view.phase === 'finished' && view.match.matchResult ? view.match.matchResult : null;
  const interactive = view.phase === 'active' && round != null && round.phase !== 'round-over';
  const isMyTurn = interactive && round!.turnSeat === youSeat;

  const runAction = useCallback(
    async <T,>(kind: Exclude<ActionKind, null>, event: keyof ClientToServerEvents, payload: unknown): Promise<AckResult<T> | null> => {
      if (actionBusyRef.current) return null;
      actionBusyRef.current = kind;
      setActionBusy(kind);
      const result = await gameSocket.request<T>(event, payload);
      actionBusyRef.current = null;
      setActionBusy(null);
      if (!result.ok) {
        toast(t(errorMessageKey(result.error.code)), 'error');
        playSound('error');
        haptic([12, 30, 12]);
      }
      return result;
    },
    [toast, t, playSound, haptic],
  );

  // Selection is only meaningful while it is your own turn.
  useEffect(() => {
    if (!isMyTurn) {
      setSelectedId(null);
      setGroupMode(false);
      setDropActive(false);
    }
  }, [isMyTurn, round?.turnSeat]);

  useEffect(() => {
    if (selectedId && round && !round.hand.some((tile) => tile.id === selectedId)) {
      setSelectedId(null);
    }
  }, [round, selectedId]);

  useEffect(() => {
    if (overlayRound || overlayMatch) {
      setGroupMode(false);
      setDropActive(false);
    }
  }, [overlayRound, overlayMatch]);

  // -----------------------------------------------------------------------
  // Smart feedback driven by state changes
  // -----------------------------------------------------------------------
  const prevTurnRef = useRef<{ turnSeat: number; phase: string } | null>(null);
  const prevMoveSeqRef = useRef<number | null>(null);
  const lastAnimatedSeqRef = useRef<number | null>(round?.lastMove?.seq ?? null);

  useEffect(() => {
    if (!round) return;
    const phase = round.phase;
    const myActiveTurn = view.phase === 'active' && phase !== 'round-over' && round.turnSeat === youSeat;
    const prevTurn = prevTurnRef.current;
    const prevMoveSeq = prevMoveSeqRef.current;
    const moveSeq = round.lastMove?.seq ?? null;

    if (prevTurn === null) {
      if (myActiveTurn) {
        const timer = window.setTimeout(() => playSound('turn'), 260);
        prevTurnRef.current = { turnSeat: round.turnSeat, phase };
        prevMoveSeqRef.current = moveSeq;
        return () => window.clearTimeout(timer);
      }
    } else {
      if (round.turnSeat !== prevTurn.turnSeat && myActiveTurn) {
        playSound('turn');
        haptic(8);
      }
      if (moveSeq !== null && moveSeq !== prevMoveSeq && round.lastMove) {
        const move = round.lastMove;
        if (move.seat !== youSeat) {
          if (move.kind === 'draw') playSound('draw');
          else if (move.kind === 'take-discard') playSound('take');
          else if (move.kind === 'discard' || move.kind === 'pass') playSound('discard');
        }
      }
    }
    prevTurnRef.current = { turnSeat: round.turnSeat, phase };
    prevMoveSeqRef.current = moveSeq;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.turnSeat, round?.phase, round?.lastMove?.seq, view.phase]);

  // Animate a newly drawn / taken tile flying from the stock or discard pile into the rack (own moves only).
  useEffect(() => {
    if (!round?.lastMove) return;
    const seq = round.lastMove.seq;
    if (seq === lastAnimatedSeqRef.current) return;
    lastAnimatedSeqRef.current = seq;
    const move = round.lastMove;
    if (move.seat !== youSeat || !round.drawnTileId) return;
    if (move.kind === 'draw') {
      setRackEntry({ tileId: round.drawnTileId, source: 'stock' });
    } else if (move.kind === 'take-discard' && move.tile?.id === round.drawnTileId) {
      setRackEntry({ tileId: round.drawnTileId, source: 'discard' });
    } else {
      return;
    }
    const timer = window.setTimeout(() => setRackEntry(null), 1100);
    return () => window.clearTimeout(timer);
  }, [round?.lastMove, round?.drawnTileId, youSeat]);

  // -----------------------------------------------------------------------
  // Gameplay handlers
  // -----------------------------------------------------------------------
  if (!round || !me) {
    return (
      <main className="game-screen" data-orientation={landscape ? 'landscape' : 'portrait'} data-count={playerCount}>
        <div className="flex h-full items-center justify-center text-[#a79c8e]">{t('common.loading')}</div>
      </main>
    );
  }

  const topDiscard = round.discards.length > 0 ? round.discards[round.discards.length - 1]! : null;
  const lockedTileId = round.phase === 'awaiting-discard' && round.drawnFromDiscard ? round.drawnTileId : null;
  const canDiscardNow =
    isMyTurn && (round.phase === 'awaiting-discard' || round.phase === 'awaiting-first-discard');
  const selectedTile = selectedId ? round.hand.find((tile) => tile.id === selectedId) ?? null : null;
  const selectedLocked = Boolean(selectedId && lockedTileId && selectedId === lockedTileId);
  const discardDisabled = !selectedTile || selectedLocked || !canDiscardNow || actionBusy !== null;
  const canDrawNow = isMyTurn && round.phase === 'awaiting-draw' && round.stockCount > 0 && actionBusy === null;
  const canTakeNow =
    isMyTurn &&
    round.phase === 'awaiting-draw' &&
    topDiscard !== null &&
    topDiscard.bySeat === ((youSeat + playerCount - 1) % playerCount) &&
    actionBusy === null;
  const canPassNow = isMyTurn && round.phase === 'awaiting-draw' && round.stockCount === 0 && actionBusy === null;

  const selectTile = (tileId: string) => {
    if (groupMode) return;
    haptic(5);
    setSelectedId((prev) => {
      const next = prev === tileId ? null : tileId;
      playSound(next ? 'select' : 'deselect');
      return next;
    });
  };

  const handleDraw = async () => {
    if (!isMyTurn || round.phase !== 'awaiting-draw' || round.stockCount <= 0) return;
    const res = await runAction<{ drawn: true }>('draw', 'game:draw', { actionId: newActionId() });
    if (res?.ok) {
      playSound('draw');
      haptic(8);
    }
  };

  const handleTakeDiscard = async () => {
    if (!isMyTurn || round.phase !== 'awaiting-draw' || !topDiscard) return;
    const res = await runAction<{ taken: true }>('take', 'game:takeDiscard', { actionId: newActionId() });
    if (res?.ok) {
      playSound('take');
      haptic(10);
    }
  };

  const handleDiscard = async (tileId: string) => {
    if (!canDiscardNow || lockedTileId === tileId) return;
    if (!round.hand.some((tile) => tile.id === tileId)) return;
    const res = await runAction<{ won: boolean }>('discard', 'game:discard', {
      tileId,
      actionId: newActionId(),
    });
    if (res?.ok) {
      playSound('discard');
      haptic(12);
      setSelectedId(null);
      setDropActive(false);
      setGroupMode(false);
    }
  };

  const handlePass = async () => {
    if (!canPassNow) return;
    const res = await runAction<{ ended: true }>('pass', 'game:pass', { actionId: newActionId() });
    if (res?.ok) playSound('discard');
  };

  const handleNextRound = async () => {
    if (!isHost) return;
    const res = await runAction<{ roundNumber: number }>('next', 'room:nextRound', {
      actionId: newActionId(),
    });
    if (res?.ok) {
      playSound('start');
      haptic(10);
    }
  };

  const handlePlayAgain = async () => {
    if (!isHost) return;
    const res = await runAction<{ phase: string }>('playAgain', 'room:playAgain', {
      actionId: newActionId(),
    });
    if (res?.ok) {
      playSound('start');
      haptic(10);
    }
  };

  const handleLeaveConfirm = async () => {
    if (leaving) return;
    setLeaving(true);
    const ok = await onLeave();
    if (!ok) {
      setLeaving(false);
      setLeaveOpen(false);
    }
  };

  const handleReturnHome = async () => {
    if (leaving) return;
    setLeaving(true);
    await onLeave();
    setLeaving(false);
  };

  const checkPointOverDiscard = (x: number, y: number): boolean => {
    const el = discardDropRef.current;
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    const pad = 14;
    return x >= rect.left - pad && x <= rect.right + pad && y >= rect.top - pad && y <= rect.bottom + pad;
  };

  const copyInvite = async () => {
    const url = inviteUrlFor(view.code);
    const ok = await copyText(url);
    if (ok) {
      setCopiedInvite(true);
      toast(t('lobby.linkCopied'), 'success');
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } else {
      toast(t('error.GENERIC'), 'error');
    }
  };

  const toggleGroups = () => {
    const next = !groupMode;
    if (next) {
      if (sortMode !== 'manual') setSortMode('manual');
      toast(t('game.groupModeOn'), 'info');
      haptic(6);
    }
    setGroupMode(next);
    setSelectedId(null);
  };

  // -----------------------------------------------------------------------
  // Opponent positions for 2, 3 or 4 players
  // Turn order is counterclockwise: next player sits on the right, previous on the left.
  // -----------------------------------------------------------------------
  const nextSeat = ((youSeat + 1) % playerCount) as 0 | 1 | 2 | 3;
  const prevSeat = ((youSeat + playerCount - 1) % playerCount) as 0 | 1 | 2 | 3;
  const rightSeat = playerCount >= 3 ? nextSeat : null;
  const leftSeat = playerCount >= 3 ? prevSeat : null;
  const acrossSeat = playerCount === 2 ? nextSeat : playerCount === 4 ? (((youSeat + 2) % 4) as 0 | 1 | 2 | 3) : null;
  const rightPlayer = rightSeat !== null ? playersBySeat.get(rightSeat) : undefined;
  const leftPlayer = leftSeat !== null ? playersBySeat.get(leftSeat) : undefined;
  const acrossPlayer = acrossSeat !== null ? playersBySeat.get(acrossSeat) : undefined;

  const currentPlayer = playersBySeat.get(round.turnSeat);
  const waitingName = currentPlayer?.name ?? t('common.player');
  const waitingText = !interactive
    ? t('game.winnerBanner')
    : currentPlayer && !currentPlayer.connected
      ? secondsLeft !== null
        ? t('game.offlineWaiting', { name: waitingName, time: formatCountdown(secondsLeft) })
        : t('game.offlineNoDeadline', { name: waitingName })
      : t('game.waitingOther', { name: waitingName });

  let discardHintText: string;
  if (groupMode) discardHintText = t('game.groupModeOn');
  else if (selectedLocked) discardHintText = t('game.lockedHint');
  else if (!selectedTile) discardHintText = t('game.selectHint');
  else discardHintText = physicalTileLabel(selectedTile, okey, t);
  const selectedMiniTile = selectedTile && !selectedLocked ? selectedTile : null;

  return (
    <main
      className="game-screen"
      data-orientation={landscape ? 'landscape' : 'portrait'}
      data-count={playerCount}
      data-round={round.roundNumber}
    >
      {/* Top bar */}
      <header className="game-top">
        <button
          type="button"
          className="icon-btn !h-9 !w-9 !rounded-xl"
          aria-label={t('game.menu')}
          onClick={() => setMenuOpen(true)}
        >
          <MenuIcon size={17} />
        </button>

        <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
          <span className="text-[9px] font-extrabold uppercase tracking-[0.2em] text-[#c9a45c]">
            {t('common.round')}
          </span>
          <span className="font-sans text-[19px] font-extrabold leading-none tracking-[-0.01em] text-[#f4ead9]">
            {round.roundNumber}
          </span>
        </div>

        <button
          type="button"
          className="icon-btn !h-9 !w-9 !rounded-xl"
          aria-label={t('rulesQuick.title')}
          onClick={() => setRulesOpen(true)}
        >
          <BookOpen size={16} />
        </button>
      </header>

      {/* Left opponent (previous player) */}
      <div className="game-left">
        {leftSeat !== null && leftPlayer && (
          <OpponentChip
            player={leftPlayer}
            side="side"
            active={interactive && round.turnSeat === leftSeat}
            tileCount={round.handCounts[leftSeat] ?? 0}
          />
        )}
      </div>

      {/* Center cluster: across opponent (2P / 4P) + table */}
      <div className="game-cluster">
        {acrossSeat !== null && acrossPlayer && (
          <OpponentChip
            player={acrossPlayer}
            side="across"
            active={interactive && round.turnSeat === acrossSeat}
            tileCount={round.handCounts[acrossSeat] ?? 0}
          />
        )}
        <CenterTable
          round={round}
          canDraw={canDrawNow}
          canTake={canTakeNow}
          canDiscard={canDiscardNow && !groupMode && actionBusy === null}
          discardReady={Boolean(selectedTile) && !selectedLocked}
          onDraw={handleDraw}
          onTake={handleTakeDiscard}
          discardDropRef={discardDropRef}
          dropActive={dropActive && canDiscardNow}
        />
      </div>

      {/* Right opponent (next player) */}
      <div className="game-right">
        {rightSeat !== null && rightPlayer && (
          <OpponentChip
            player={rightPlayer}
            side="side"
            active={interactive && round.turnSeat === rightSeat}
            tileCount={round.handCounts[rightSeat] ?? 0}
          />
        )}
      </div>

      {/* Bottom dock: own row, physical rack, contextual action bar */}
      <div className="game-dock">
        <div className="game-own-row" data-active={isMyTurn ? 'true' : 'false'}>
          <div className="own-identity">
            <Avatar avatarId={me.avatarId} size={landscape ? 20 : 24} />
            <span className="own-name">{me.name}</span>
            {isMyTurn ? (
              <span className="own-turn-pill">
                <span className="turn-dot" />
                {t('game.yourTurnPill')}
              </span>
            ) : (
              <span className="own-score">
                {me.score} {t('common.pts')}
              </span>
            )}
          </div>
          <div className="sort-controls" role="group" aria-label={t('settings.sort')}>
            <button
              type="button"
              className="sort-btn"
              data-active={sortMode === 'color' ? 'true' : 'false'}
              aria-pressed={sortMode === 'color'}
              aria-label={t('game.sortColorAria')}
              onClick={() => {
                setGroupMode(false);
                setSortMode('color');
                haptic(5);
                playSound('tap');
              }}
            >
              <Palette size={12} />
              <span className="sort-label">{t('game.sortColor')}</span>
            </button>
            <button
              type="button"
              className="sort-btn"
              data-active={sortMode === 'number' ? 'true' : 'false'}
              aria-pressed={sortMode === 'number'}
              aria-label={t('game.sortNumberAria')}
              onClick={() => {
                setGroupMode(false);
                setSortMode('number');
                haptic(5);
                playSound('tap');
              }}
            >
              <Hash size={12} />
              <span className="sort-label">{t('game.sortNumber')}</span>
            </button>
            <button
              type="button"
              className="sort-btn"
              data-active={sortMode === 'manual' && !groupMode ? 'true' : 'false'}
              aria-pressed={sortMode === 'manual' && !groupMode}
              aria-label={t('game.sortManualAria')}
              onClick={() => {
                setGroupMode(false);
                setSortMode('manual');
                haptic(5);
                playSound('tap');
              }}
            >
              <Hand size={12} />
              <span className="sort-label">{t('game.sortManual')}</span>
            </button>
            <button
              type="button"
              className="sort-btn sort-btn-groups"
              data-active={groupMode ? 'true' : 'false'}
              data-icon-only="true"
              aria-pressed={groupMode}
              aria-label={t('game.groupsAria')}
              title={t('game.groups')}
              onClick={toggleGroups}
            >
              <BetweenHorizontalEnd size={12} />
              <span className="sort-label">{t('game.groups')}</span>
            </button>
          </div>
        </div>

        <TileRack
          tiles={orderedTiles}
          okey={okey}
          selectedId={selectedId}
          drawnTileId={round.drawnTileId}
          lockedTileId={lockedTileId}
          singleRow={landscape}
          groupMode={groupMode}
          breakBefore={breakBefore}
          entry={rackEntry}
          activeGlow={isMyTurn}
          canDropTile={(tileId) =>
            canDiscardNow &&
            !groupMode &&
            tileId !== lockedTileId &&
            round.hand.some((tile) => tile.id === tileId) &&
            actionBusy === null
          }
          isPointOverDiscard={checkPointOverDiscard}
          onSelect={selectTile}
          onReorder={reorderTo}
          onDropDiscard={(tileId) => void handleDiscard(tileId)}
          onDiscardHover={(active) => setDropActive(active)}
          onDragStart={() => {
            if (selectedId) setSelectedId(null);
          }}
          onToggleBreak={(tileId) => toggleBreakBefore(tileId)}
          onBreakLimit={() => toast(t('game.groupLimit'), 'error')}
        />

        <div className="game-action-bar">
          <AnimatePresence mode="wait" initial={false}>
            {isMyTurn && round.phase === 'awaiting-draw' ? (
              <motion.div
                key={`draw-${round.stockCount === 0 ? 'empty' : 'stock'}`}
                className="action-row"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
              >
                {round.stockCount > 0 ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary action-btn"
                      onClick={handleDraw}
                      disabled={!canDrawNow}
                    >
                      <ArrowDownToLine size={16} />
                      {t('game.drawTile')}
                      <span className="action-btn-sub">· {round.stockCount}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary action-btn"
                      onClick={handleTakeDiscard}
                      disabled={!canTakeNow || !topDiscard}
                    >
                      {topDiscard ? (
                        <span
                          className="action-mini-tile"
                          data-color={
                            isWild(topDiscard.tile, okey)
                              ? okey.color
                              : topDiscard.tile.kind === 'number'
                                ? topDiscard.tile.color
                                : okey.color
                          }
                        >
                          {topDiscard.tile.kind === 'number'
                            ? isWild(topDiscard.tile, okey)
                              ? okey.number
                              : topDiscard.tile.number
                            : okey.number}
                        </span>
                      ) : (
                        <Hand size={15} />
                      )}
                      {t('game.takeDiscard')}
                    </button>
                  </>
                ) : (
                  <>
                    {topDiscard && (
                      <button
                        type="button"
                        className="btn btn-primary action-btn"
                        onClick={handleTakeDiscard}
                        disabled={!canTakeNow}
                      >
                        <span
                          className="action-mini-tile"
                          data-color={topDiscard.tile.kind === 'number' ? topDiscard.tile.color : okey.color}
                        >
                          {topDiscard.tile.kind === 'number'
                            ? isWild(topDiscard.tile, okey)
                              ? okey.number
                              : topDiscard.tile.number
                            : okey.number}
                        </span>
                        {t('game.takeDiscard')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary action-btn"
                      onClick={handlePass}
                      disabled={!canPassNow}
                    >
                      {t('game.endRound')}
                    </button>
                  </>
                )}
              </motion.div>
            ) : isMyTurn && (round.phase === 'awaiting-first-discard' || round.phase === 'awaiting-discard') ? (
              <motion.div
                key="discard"
                className="action-row"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
              >
                <div className="action-hint" data-locked={selectedLocked ? 'true' : 'false'} aria-live="polite">
                  {selectedMiniTile && (
                    <span
                      className="action-mini-tile"
                      data-color={
                        isWild(selectedMiniTile, okey)
                          ? okey.color
                          : selectedMiniTile.kind === 'number'
                            ? selectedMiniTile.color
                            : okey.color
                      }
                    >
                      {selectedMiniTile.kind === 'number' ? selectedMiniTile.number : okey.number}
                    </span>
                  )}
                  <span className="line-clamp-2 min-w-0">{discardHintText}</span>
                </div>
                {groupMode ? (
                  <button
                    type="button"
                    className="btn btn-gold action-btn !flex-none !px-5"
                    onClick={toggleGroups}
                  >
                    <Check size={16} />
                    {t('common.done')}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary action-btn !flex-none !px-5"
                    onClick={() => selectedId && void handleDiscard(selectedId)}
                    disabled={discardDisabled}
                  >
                    {t('game.discardTile')}
                  </button>
                )}
              </motion.div>
            ) : (
              <motion.div
                key="waiting"
                className="action-row"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
              >
                <div className="action-hint action-wait" aria-live="polite">
                  {interactive && currentPlayer && !currentPlayer.connected ? (
                    <WifiOff size={14} className="shrink-0 text-[#e3a2a2]" />
                  ) : (
                    <span className={`turn-dot shrink-0 !h-1.5 !w-1.5 ${interactive ? '!bg-[#e6cc93]' : '!bg-[#8f8578]'}`} />
                  )}
                  <span className="truncate">{waitingText}</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Offline / reconnecting banner */}
      {(connection === 'offline' || connection === 'connecting') && (
        <div className="reconnect-banner" role="alert">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#e6cc93]/30 border-t-[#e6cc93]" />
          <div className="min-w-0">
            <div className="text-[12px] font-extrabold text-[#f4ead9]">{t('game.reconnectingTitle')}</div>
            <div className="text-[10px] font-medium text-[#a79c8e]">{t('game.reconnectingSub')}</div>
          </div>
        </div>
      )}

      {overlayRound && (
        <RoundResultsOverlay
          view={view}
          outcome={overlayRound}
          busy={actionBusy === 'next'}
          onNextRound={() => void handleNextRound()}
        />
      )}

      {overlayMatch && (
        <MatchResultsOverlay
          view={view}
          busy={actionBusy === 'playAgain' || leaving}
          onPlayAgain={() => void handlePlayAgain()}
          onReturnHome={() => void handleReturnHome()}
        />
      )}

      {/* Menu sheet */}
      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title={t('game.menu')}>
        <div className="flex flex-col gap-2 pb-2">
          <div className="mb-1 flex items-center justify-between gap-3 rounded-2xl border border-[#c9a45c]/18 bg-black/25 px-3.5 py-3">
            <div className="min-w-0">
              <div className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#c9a45c]">{t('lobby.roomCode')}</div>
              <div className="font-display mt-1 text-[24px] font-bold leading-none tracking-[0.08em] text-[#f4ead9]">
                {view.code}
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm shrink-0" onClick={() => void copyInvite()}>
              {copiedInvite ? <Check size={14} /> : <Copy size={14} />}
              {copiedInvite ? t('common.copied') : t('game.copyInvite')}
            </button>
          </div>

          <button
            type="button"
            className="menu-row"
            onClick={() => {
              setMenuOpen(false);
              setSettingsOpen(true);
            }}
          >
            <Settings size={17} className="text-[#e6cc93]" />
            <span className="flex-1 text-[13.5px] font-bold text-[#f4ead9]">{t('common.settings')}</span>
            <ChevronRight size={15} className="text-[#c9a45c]" />
          </button>

          <button
            type="button"
            className="btn btn-danger mt-2 min-h-[52px] w-full !justify-start !px-4"
            onClick={() => {
              setMenuOpen(false);
              setLeaveOpen(true);
            }}
          >
            <LogOut size={17} />
            {t('game.leaveConfirm')}
          </button>
        </div>
      </Sheet>

      <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title={t('settings.title')}>
        <SettingsPanel />
      </Sheet>

      <Sheet open={rulesOpen} onClose={() => setRulesOpen(false)} title={t('rulesQuick.title')}>
        <QuickRules />
      </Sheet>

      <ConfirmDialog
        open={leaveOpen}
        title={t('game.leaveTitle')}
        body={view.phase === 'active' ? t('game.leaveActive') : t('game.leaveFinished')}
        confirmLabel={t('game.leaveConfirm')}
        cancelLabel={t('game.leaveCancel')}
        tone="danger"
        busy={leaving}
        onConfirm={() => void handleLeaveConfirm()}
        onCancel={() => setLeaveOpen(false)}
      />
    </main>
  );
}

