'use client';

import { motion } from 'motion/react';
import { PageHeader, ScreenAura } from '../../components/ui/Chrome';
import { FullRules } from '../../components/rules/Rules';
import { useApp } from '../../components/providers/AppProvider';

export default function RulesPage() {
  const { t } = useApp();
  return (
    <main className="screen screen-scroll">
      <ScreenAura />
      <div className="container-app relative z-10 flex min-h-[100dvh] flex-col pb-[max(20px,var(--safe-bottom))] pt-[max(8px,var(--safe-top))]">
        <PageHeader />
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <div className="mb-4 mt-2">
            <p className="eyebrow">{t('common.rules')}</p>
            <h1 className="font-display mt-1.5 text-[38px] font-semibold leading-none text-[#f4ead9]">
              {t('rulesQuick.title')}
            </h1>
          </div>
          <FullRules />
        </motion.div>
      </div>
    </main>
  );
}
