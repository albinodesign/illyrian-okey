'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import { ArrowRight, BookOpen, ChevronRight, KeyRound, Settings, Users } from 'lucide-react';
import { LogoLockup, LogoMark } from '../components/brand/Logo';
import { OrnamentLine } from '../components/brand/Ornament';
import { ScreenAura } from '../components/ui/Chrome';
import { useApp } from '../components/providers/AppProvider';
import type { RoomSummary } from '../shared/protocol';

export default function HomePage() {
  const { t, stats, connection } = useApp();
  const [summary, setSummary] = useState<RoomSummary | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => {
      fetch('/api/me/room', { cache: 'no-store', credentials: 'include' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { room: RoomSummary | null } | null) => {
          if (alive) setSummary(data?.room ?? null);
        })
        .catch(() => undefined);
    };
    load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const statsText = stats
    ? t('home.stats', { players: stats.onlinePlayers, rooms: stats.activeRooms })
    : connection === 'offline'
      ? t('common.offline')
      : t('home.statsLoading');

  const returnLabel =
    summary?.phase === 'lobby'
      ? t('home.returnLobby', { code: summary.code })
      : summary?.phase === 'active'
        ? t('home.returnGame', { code: summary.code })
        : t('home.returnResults', { code: summary?.code ?? '' });

  return (
    <main className="screen flex min-h-[100dvh] flex-col overflow-hidden">
      <ScreenAura />
      <div className="container-app relative z-10 flex min-h-[100dvh] flex-1 flex-col pb-[max(14px,var(--safe-bottom))] pt-[max(10px,var(--safe-top))]">
        {/* Header */}
        <header className="flex h-[52px] items-center justify-between">
          <LogoLockup compact />
          <Link href="/settings" aria-label={t('common.settings')} className="icon-btn">
            <Settings size={18} />
          </Link>
        </header>

        {/* Hero */}
        <section className="flex flex-1 flex-col items-center justify-center py-2 text-center">
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }}
            className="relative"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-[190px] w-[190px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#c9a45c]/15 sm:h-[220px] sm:w-[220px]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 h-[226px] w-[226px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-[#c9a45c]/10"
            />
            <LogoMark
              size={152}
              className="hero-logo relative drop-shadow-[0_26px_34px_rgba(0,0,0,0.65)]"
            />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.12 }}
            className="mt-4 flex flex-col items-center"
          >
            <h1 className="flex flex-col items-center leading-none">
              <span className="font-sans text-[11px] font-bold uppercase tracking-[0.56em] text-[#e6cc93]">
                Illyrian
              </span>
              <span className="font-display mt-1 text-[clamp(50px,8.8dvh,68px)] font-bold uppercase leading-[0.92] tracking-[0.17em] text-[#f4ead9] [text-shadow:0_2px_0_rgba(255,255,255,0.06),0_18px_30px_rgba(0,0,0,0.5)]">
                Okey
              </span>
            </h1>
            <OrnamentLine className="mt-2.5 w-[230px]" />
            <p className="mt-2.5 max-w-[290px] text-balance text-[12px] font-semibold uppercase leading-relaxed tracking-[0.11em] text-[#c7bbab]">
              {t('brand.tagline')}
            </p>
          </motion.div>

          <div className="mt-4 flex h-[28px] items-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#c9a45c]/16 bg-black/25 px-3 py-1.5 text-[10.5px] font-semibold tracking-[0.02em] text-[#a79c8e]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  connection === 'online' ? 'bg-[#6fbf8f] shadow-[0_0_8px_rgba(111,191,143,0.8)]' : 'bg-[#c9a45c]/60 animate-soft-pulse'
                }`}
              />
              {statsText}
            </span>
          </div>
        </section>

        {/* Actions */}
        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.22 }}
          className="mx-auto flex w-full max-w-[392px] flex-col gap-3"
          aria-label="Start playing"
        >
          {summary && (
            <Link
              href={`/room/${summary.code}`}
              className="flex items-center gap-3 rounded-2xl border border-[#c9a45c]/30 bg-[#c9a45c]/10 px-4 py-3 text-left transition-colors hover:bg-[#c9a45c]/15"
            >
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#e6cc93] opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#e6cc93]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[9.5px] font-bold uppercase tracking-[0.18em] text-[#c9a45c]">
                  {t('home.returnTitle')}
                </span>
                <span className="mt-0.5 block truncate text-[13px] font-bold text-[#f4ead9]">
                  {returnLabel}
                </span>
              </span>
              <ChevronRight size={17} className="shrink-0 text-[#e6cc93]" />
            </Link>
          )}

          <Link
            href="/create"
            className="btn btn-primary btn-lg group !h-[66px] w-full !justify-start !gap-3.5 !rounded-[20px] !px-4 text-left"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] border border-white/15 bg-black/20 text-[#ffe6bd]">
              <Users size={19} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-extrabold leading-tight tracking-[0.01em]">
                {t('home.create')}
              </span>
              <span className="mt-0.5 block text-[11px] font-medium leading-tight text-[#ffe5d8]/80">
                {t('home.createSub')}
              </span>
            </span>
            <ArrowRight size={18} className="shrink-0 text-[#ffe6bd] transition-transform group-active:translate-x-0.5" />
          </Link>

          <Link
            href="/join"
            className="btn btn-secondary btn-lg group !h-[66px] w-full !justify-start !gap-3.5 !rounded-[20px] !px-4 text-left"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] border border-[#c9a45c]/30 bg-[#c9a45c]/10 text-[#e6cc93]">
              <KeyRound size={19} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-extrabold leading-tight tracking-[0.01em] text-[#f4ead9]">
                {t('home.join')}
              </span>
              <span className="mt-0.5 block text-[11px] font-medium leading-tight text-[#a79c8e]">
                {t('home.joinSub')}
              </span>
            </span>
            <ArrowRight size={18} className="shrink-0 text-[#c9a45c] transition-transform group-active:translate-x-0.5" />
          </Link>
        </motion.section>

        {/* Footer */}
        <footer className="mt-4 flex items-center justify-between px-1 pt-1">
          <Link
            href="/rules"
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl px-1 text-[12px] font-bold text-[#c9bda9] transition-colors hover:text-[#f4ead9]"
          >
            <BookOpen size={15} className="text-[#c9a45c]" />
            {t('home.howToPlay')}
          </Link>
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6f665d]">
            {t('brand.classic')}
          </span>
        </footer>
      </div>
    </main>
  );
}
