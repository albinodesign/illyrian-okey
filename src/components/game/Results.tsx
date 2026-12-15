'use client';

import { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { Clock, Crown, LogOut, RotateCcw, Sparkles, Star, WifiOff } from 'lucide-react';
import type { PublicPlayer, RoomView, RoundOutcome } from '../../shared/protocol';
import type { GroupTile, TileFace, WinInfo } from '../../engine/types';
import { useApp } from '../providers/AppProvider';
import { Avatar } from '../ui/Avatar';
import { OrnamentLine } from '../brand/Ornament';
import { OkeyTile, physicalTileLabel } from './Tile';
import { TILE_SIZE } from '../../lib/tileMetrics';
import {
  COLOR_LETTERS,
  COLOR_NAME_KEYS,
  formatGroupCaption,
  isWild,
} from '../../lib/ui';

function playerName(players: PublicPlayer[], seat: number, fallback: string): string {
  return players.find((p) => p.seat === seat)?.name ?? fallback;
}

function WinningGroup({ group, okey, index }: { group: WinInfo['groups'][number]; okey: TileFace; index: number }) {
  const { t, reducedMotion } = useApp();
  const caption = formatGroupCaption(group, t);
  const ariaTiles = group.tiles
    .map((gt: GroupTile) => {
      const base = physicalTileLabel(gt.tile, okey, t);
      if (gt.represents && (gt.tile.kind === 'false-joker' || isWild(gt.tile, okey))) {
        return `${base} (${t('result.wildAs', { face: `${t(COLOR_NAME_KEYS[gt.represents.color])} ${gt.represents.number}` })})`;
      }
      return base;
    })
    .join(', ');
  const tileW = TILE_SIZE.result;
  return (
    <motion.div
      className="flex flex-col rounded-[14px] border border-[#c9a45c]/16 bg-black/25 px-2 pb-1.5 pt-1.5"
      role="group"
      aria-label={`${caption}: ${ariaTiles}`}
      initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: 0.08 + index * 0.05, duration: 0.26, ease: [0.2, 0.8, 0.2, 1] }}
    >
      <div className="flex flex-wrap items-start justify-center gap-1.5">
        {group.tiles.map((gt) => {
          const special = gt.tile.kind === 'false-joker' || isWild(gt.tile, okey);
          const note = special && gt.represents ? `${COLOR_LETTERS[gt.represents.color]}${gt.represents.number}` : '';
          return (
            <div key={gt.tile.id} className="flex flex-col items-center gap-0.5" style={{ width: tileW + 1 }}>
              <OkeyTile tile={gt.tile} okey={okey} width={tileW} />
              <span className="h-[10px] text-[8px] font-extrabold leading-none tracking-[0.02em] text-[#e6cc93]">
                {note}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-0.5 text-center text-[8.5px] font-bold uppercase tracking-[0.07em] text-[#9b9081]">
        {caption}
      </div>
    </motion.div>
  );
}

export function WinningHandView({ winInfo, okey }: { winInfo: WinInfo; okey: TileFace }) {
  return (
    <div className="flex flex-wrap justify-center gap-1.5">
      {winInfo.groups.map((group, idx) => (
        <WinningGroup key={idx} group={group} okey={okey} index={idx} />
      ))}
    </div>
  );
}

function useOutcomeSound(winnerSeat: number | null, youSeat: number, hapticPattern: number | number[]) {
  const { playSound, haptic } = useApp();
  const played = useRef(false);
  useEffect(() => {
    if (played.current) return;
    played.current = true;
    if (winnerSeat === null) {
      playSound('turn');
    } else if (winnerSeat === youSeat) {
      playSound('win');
      haptic([20, 40, 20, 40, 60]);
    } else {
      playSound('lose');
      haptic(14);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

function DeltaChip({ delta }: { delta: number }) {
  const { t } = useApp();
  if (delta === 0) {
    return <span className="inline-flex h-[22px] min-w-[40px] items-center justify-center rounded-full border border-[#c9a45c]/15 bg-black/20 px-2 text-[11px] font-bold text-[#8f8578]">{t('result.pointsKept')}</span>;
  }
  return (
    <span className="inline-flex h-[22px] min-w-[40px] items-center justify-center rounded-full border border-red-400/25 bg-red-500/10 px-2 text-[11.5px] font-extrabold tabular-nums text-[#ffb7b7]">
      {t('result.pointsLost', { n: Math.abs(delta) })}
    </span>
  );
}

export function RoundResultsOverlay({
  view,
  outcome,
  busy,
  onNextRound,
}: {
  view: RoomView;
  outcome: RoundOutcome;
  busy: boolean;
  onNextRound: () => void;
}) {
  const { t } = useApp();
  const round = view.round!;
  const youSeat = view.youSeat;
  const host = view.players.find((p) => p.isHost);
  const isHost = view.hostSeat === youSeat;
  const winInfo = outcome.winInfo;
  useOutcomeSound(outcome.winnerSeat, youSeat, 12);

  const winner = outcome.winnerSeat !== null ? view.players.find((p) => p.seat === outcome.winnerSeat) : null;
  const winnerName = winner?.name ?? t('common.player');
  const hasRealWild = Boolean(winInfo?.groups.some((g) => g.tiles.some((gt) => isWild(gt.tile, round.okey))));

  let badgeLabel = '';
  if (winInfo) {
    if (winInfo.sevenPairs && winInfo.okeyDiscard) badgeLabel = t('result.both');
    else if (winInfo.sevenPairs) badgeLabel = t('result.sevenPairs');
    else if (winInfo.okeyDiscard) badgeLabel = t('result.okeyDiscard');
    else badgeLabel = t('result.classic');
  }

  const orderedPlayers = [...view.players].sort(
    (a, b) => (a.seat === youSeat ? -1 : b.seat === youSeat ? 1 : a.seat - b.seat),
  );

  return (
    <div
      className="result-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t('result.roundComplete', { n: outcome.roundNumber })}
    >
      <div className="result-scroll">
        <div className="ambient-pattern" aria-hidden="true" />
        <motion.div
          className="result-inner relative z-10"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}
        >
        <OrnamentLine className="w-full max-w-[260px]" />
        <p className="eyebrow mt-2.5 text-center">{t('result.roundComplete', { n: outcome.roundNumber })}</p>

        {outcome.kind === 'win' && winInfo && winner ? (
          <>
            <div className="relative mt-2.5">
              <Avatar avatarId={winner.avatarId} size={66} />
              <span className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full border border-[#3a2a12] bg-gradient-to-b from-[#ecd39c] to-[#c9a45c] text-[#20160a] shadow">
                <Crown size={13} />
              </span>
            </div>
            <h1 className="font-display mt-2.5 max-w-[340px] text-center text-[32px] font-semibold leading-[1.02] text-[#f4ead9]">
              {t('result.winsRound', { name: winnerName })}
            </h1>
            <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#c9a45c]/35 bg-[#c9a45c]/12 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#e6cc93]">
              <Sparkles size={12} />
              {badgeLabel}
            </span>

            <section className="mt-4 w-full rounded-[22px] border border-[#c9a45c]/18 bg-[#15110f]/75 p-2.5" aria-label={t('result.winsRound', { name: winnerName })}>
              <WinningHandView winInfo={winInfo} okey={round.okey} />
            </section>

            <div className="mt-2.5 flex w-full flex-wrap items-center justify-between gap-2 rounded-[18px] border border-[#c9a45c]/14 bg-[#15110f]/65 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <span className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-[#a79c8e]">
                  {t('result.finalDiscard')}
                </span>
                <OkeyTile tile={winInfo.discardedTile} okey={round.okey} width={28} />
              </div>
              {winInfo.okeyDiscard && (
                <span className="rounded-full border border-[#c9a45c]/35 bg-[#c9a45c]/12 px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.1em] text-[#e6cc93]">
                  {t('result.okeyDiscard')}
                </span>
              )}
            </div>
            {hasRealWild && (
              <p className="mt-2 text-center text-[10px] font-semibold text-[#9b9081]">
                {t('result.wildLegend', { face: `${t(COLOR_NAME_KEYS[round.okey.color])} ${round.okey.number}` })}
              </p>
            )}
          </>
        ) : (
          <>
            <div className="mt-3 grid h-[66px] w-[66px] place-items-center rounded-full border border-[#c9a45c]/35 bg-[#c9a45c]/10 text-[#e6cc93]">
              <span className="font-display text-[26px] font-bold leading-none">=</span>
            </div>
            <h1 className="font-display mt-3 text-center text-[34px] font-semibold leading-none text-[#f4ead9]">
              {t('result.drawnTitle')}
            </h1>
            <p className="mt-2 max-w-[300px] text-center text-[12.5px] leading-relaxed text-[#a79c8e]">
              {t('result.drawnSub')}
            </p>
          </>
        )}

        {/* Scoreboard */}
        <section className="mt-4 w-full rounded-[22px] border border-[#c9a45c]/18 bg-[#15110f]/75 px-3 py-2" aria-label={t('result.scores')}>
          <div className="px-1 pb-1 pt-1.5 text-[9px] font-bold uppercase tracking-[0.18em] text-[#c9a45c]">
            {t('result.scores')}
          </div>
          <div className="divide-y divide-[#c9a45c]/10">
            {orderedPlayers.map((p) => {
              const isWinner = p.seat === outcome.winnerSeat;
              return (
                <div key={p.seat} className="flex items-center gap-2.5 py-2" data-testid={`score-row-${p.seat}`}>
                  <Avatar avatarId={p.avatarId} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[12.5px] font-bold text-[#f4ead9]">{p.name}</span>
                      {p.seat === youSeat && (
                        <span className="rounded-full bg-[#c9a45c]/18 px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.06em] text-[#e6cc93]">
                          {t('common.you')}
                        </span>
                      )}
                      {isWinner && <Crown size={12} className="shrink-0 text-[#e6cc93]" />}
                    </div>
                  </div>
                  <DeltaChip delta={outcome.deltas[p.seat] ?? 0} />
                  <span className={`w-[42px] text-right text-[17px] font-extrabold tabular-nums ${isWinner ? 'text-[#ffe1a6]' : 'text-[#f4ead9]'}`}>
                    {outcome.scoresAfter[p.seat] ?? 0}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        </motion.div>
      </div>
      <div className="result-footer">
        <div className="result-footer-inner">
          {isHost ? (
            <button type="button" className="btn btn-primary btn-lg w-full" onClick={onNextRound} disabled={busy}>
              {busy ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  {t('result.dealing')}
                </>
              ) : (
                t('result.nextRound')
              )}
            </button>
          ) : (
            <div className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-[#c9a45c]/16 bg-black/25 px-4 text-center text-[12.5px] font-semibold text-[#c9a45c]">
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#c9a45c]/25 border-t-[#e6cc93]" />
              {t('result.waitingHost', { name: host?.name ?? t('common.host') })}
            </div>
          )}
          <p className="mt-2 text-center text-[10px] font-semibold text-[#7d7368]">
            {outcome.matchEndReason === null ? t('result.carryOver') : ''}
          </p>
        </div>
      </div>
    </div>
  );
}

export function MatchResultsOverlay({
  view,
  busy,
  onPlayAgain,
  onReturnHome,
}: {
  view: RoomView;
  busy: boolean;
  onPlayAgain: () => void;
  onReturnHome: () => void;
}) {
  const { t } = useApp();
  const result = view.match.matchResult!;
  const youSeat = view.youSeat;
  const isHost = view.hostSeat === youSeat;
  const host = view.players.find((p) => p.isHost);
  useOutcomeSound(result.winnerSeat, youSeat, 14);

  const nameFor = (seat: number): string => {
    const entry = result.ranking.find((r) => r.seat === seat);
    return entry?.name ?? playerName(view.players, seat, t('common.player'));
  };
  const winnerName = nameFor(result.winnerSeat);
  const forfeiter = result.ranking.find((r) => r.forfeited);
  const reasonText =
    result.reason === 'score-zero'
      ? t('match.reasonZero')
      : result.reason === 'round-limit'
        ? t('match.reasonRounds')
        : t('match.reasonAbandoned', { name: forfeiter ? nameFor(forfeiter.seat) : t('common.player') });

  const rankKey = (rank: number) =>
    rank === 1 ? 'match.rank1' : rank === 2 ? 'match.rank2' : rank === 3 ? 'match.rank3' : 'match.rank4';
  const rankStyle = (rank: number) =>
    rank === 1
      ? 'from-[#ecd39c] to-[#b88e45] text-[#1c1308] border-[#f7e5b8]'
      : rank === 2
        ? 'from-[#d7d4cd] to-[#8d8a84] text-[#1b1a18] border-[#eceae4]'
        : rank === 3
          ? 'from-[#d29a6b] to-[#8f5d3a] text-[#1e120a] border-[#e7b88d]'
          : 'from-[#3a332d] to-[#241f1b] text-[#a79c8e] border-[#c9a45c]/25';

  return (
    <div
      className="result-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t('match.complete')}
      data-testid="match-results"
    >
      <div className="result-scroll">
        <div className="ambient-pattern" aria-hidden="true" />
        <motion.div
          className="result-inner relative z-10"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.2, 0.8, 0.2, 1] }}
        >
        <OrnamentLine className="w-full max-w-[260px]" />
        <p className="eyebrow mt-2.5 text-center">{t('match.complete')}</p>

        <div className="relative mt-3">
          <div className="grid h-[70px] w-[70px] place-items-center rounded-full border border-[#c9a45c]/40 bg-gradient-to-b from-[#3a2512] to-[#1b120a] text-[#f4d998] shadow-[0_0_34px_-6px_rgba(230,204,147,0.45)]">
            <Crown size={32} strokeWidth={1.6} />
          </div>
        </div>
        <h1 className="font-display mt-3 max-w-[360px] text-center text-[38px] font-semibold leading-[0.98] text-[#f4ead9]">
          {t('match.winner', { name: winnerName })}
        </h1>
        <p className="mt-2 max-w-[320px] text-center text-[12.5px] leading-relaxed text-[#a79c8e]">{reasonText}</p>

        <section className="mt-4 w-full rounded-[22px] border border-[#c9a45c]/20 bg-[#15110f]/80 px-3 py-2.5" aria-label={t('match.ranking')}>
          <div className="flex items-center justify-between px-1 pb-1.5 text-[9px] font-bold uppercase tracking-[0.18em] text-[#c9a45c]">
            <span>{t('match.ranking')}</span>
            <span>{t('match.score')}</span>
          </div>
          <div className="flex flex-col gap-1.5">
            {result.ranking.map((entry) => {
              const player = view.players.find((p) => p.seat === entry.seat);
              const name = nameFor(entry.seat);
              const mine = entry.seat === youSeat;
              const isWinner = entry.rank === 1;
              return (
                <div
                  key={entry.seat}
                  className={`flex items-center gap-2.5 rounded-[16px] border px-2.5 py-2.5 ${
                    mine ? 'border-[#c9a45c]/35 bg-[#c9a45c]/[0.07]' : 'border-transparent bg-black/20'
                  }`}
                  data-testid={`ranking-${entry.rank}`}
                >
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border bg-gradient-to-b text-[10px] font-extrabold ${rankStyle(entry.rank)}`}
                  >
                    {entry.rank}
                  </span>
                  {player ? (
                    <Avatar avatarId={player.avatarId} size={34} />
                  ) : (
                    <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full border border-dashed border-[#c9a45c]/30 bg-black/25 text-[#8f8578]">
                      <LogOut size={14} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`truncate text-[14px] font-extrabold ${isWinner ? 'text-[#ffe3ae]' : 'text-[#f4ead9]'}`}>
                        {name}
                      </span>
                      {mine && (
                        <span className="rounded-full bg-[#c9a45c]/18 px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.06em] text-[#e6cc93]">
                          {t('common.you')}
                        </span>
                      )}
                      {entry.forfeited && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-red-400/25 bg-red-500/10 px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.06em] text-[#ffb4b4]">
                          <WifiOff size={8} /> {t('match.forfeited')}
                        </span>
                      )}
                      {entry.rank === 1 && <Crown size={13} className="text-[#e6cc93]" />}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[10px] font-semibold text-[#8f8578]">
                      <span>{t('match.roundsWon', { n: entry.roundWins })}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`text-[24px] font-extrabold leading-none tabular-nums ${isWinner ? 'text-[#ffe1a6]' : 'text-[#f4ead9]'}`}>
                      {entry.score}
                    </div>
                    <div className="mt-0.5 text-[8.5px] font-bold uppercase tracking-[0.12em] text-[#8f8578]">
                      {t('common.pts')}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        </motion.div>
      </div>
      <div className="result-footer">
        <div className="result-footer-inner flex flex-col gap-2.5">
          {isHost ? (
            <>
              <button type="button" className="btn btn-primary btn-lg w-full" onClick={onPlayAgain} disabled={busy}>
                {busy ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                ) : (
                  <RotateCcw size={17} />
                )}
                {t('match.playAgain')}
              </button>
              <button type="button" className="btn btn-secondary w-full" onClick={onReturnHome} disabled={busy}>
                <LogOut size={16} /> {t('match.returnHome')}
              </button>
              <p className="px-2 text-center text-[10px] leading-relaxed text-[#7d7368]">{t('match.replayInfo')}</p>
            </>
          ) : (
            <>
              <div className="flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-[#c9a45c]/16 bg-black/25 px-4 text-center text-[12.5px] font-semibold text-[#c9a45c]">
                <Clock size={14} />
                {t('match.waitingHost', { name: host?.name ?? t('common.host') })}
              </div>
              <button type="button" className="btn btn-secondary w-full" onClick={onReturnHome}>
                <LogOut size={16} /> {t('match.returnHome')}
              </button>
            </>
          )}
          <div className="flex items-center justify-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.18em] text-[#6f665d]">
            <Star size={10} className="text-[#c9a45c]" /> {t('brand.tagline')}
          </div>
        </div>
      </div>
    </div>
  );
}

