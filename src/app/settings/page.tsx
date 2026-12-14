'use client';

import { motion } from 'motion/react';
import { PageHeader, ScreenAura } from '../../components/ui/Chrome';
import { SettingsPanel } from '../../components/settings/SettingsPanel';
import { useApp } from '../../components/providers/AppProvider';

export default function SettingsPage() {
  const { t } = useApp();
  return (
    <main className="screen screen-scroll">
      <ScreenAura />
      <div className="container-app relative z-10 flex min-h-[100dvh] flex-col pb-[max(24px,var(--safe-bottom))] pt-[max(8px,var(--safe-top))]">
        <PageHeader />
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <div className="mt-2">
            <p className="eyebrow">{t('common.settings')}</p>
            <h1 className="font-display mt-1.5 text-[38px] font-semibold leading-none text-[#f4ead9]">
              {t('settings.title')}
            </h1>
            <p className="mt-2 text-[13px] leading-relaxed text-[#a79c8e]">{t('settings.subtitle')}</p>
          </div>
          <div className="mt-6">
            <SettingsPanel />
          </div>
        </motion.div>
      </div>
    </main>
  );
}
