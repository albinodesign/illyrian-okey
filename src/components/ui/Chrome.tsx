'use client';

import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { LogoLockup } from '../brand/Logo';
import { useApp } from '../providers/AppProvider';

export function PageHeader({
  backHref = '/',
  right,
  center,
  onBack,
}: {
  backHref?: string;
  right?: ReactNode;
  center?: ReactNode;
  onBack?: () => void;
}) {
  const router = useRouter();
  const { t } = useApp();
  return (
    <header className="relative z-10 flex h-[58px] items-center justify-between gap-3">
      <button
        type="button"
        aria-label={t('common.back')}
        className="icon-btn"
        onClick={() => {
          if (onBack) onBack();
          else router.push(backHref);
        }}
      >
        <ArrowLeft size={19} />
      </button>
      <div className="min-w-0 flex-1 flex justify-center">{center ?? <LogoLockup compact />}</div>
      <div className="flex h-10 w-10 items-center justify-end">{right}</div>
    </header>
  );
}

export function ScreenAura() {
  return (
    <>
      <div className="ambient-pattern" aria-hidden="true" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[-140px] h-[360px] w-[460px] -translate-x-1/2 rounded-full opacity-60 blur-3xl"
        style={{ background: 'radial-gradient(closest-side, rgba(123,33,43,.55), transparent)' }}
      />
    </>
  );
}
