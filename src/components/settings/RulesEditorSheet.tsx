'use client';

import { useEffect, useState } from 'react';
import type { MatchSettings } from '../../shared/settings';
import { useApp } from '../providers/AppProvider';
import { Sheet } from '../ui/Sheet';
import { MatchRulesEditor } from './MatchRules';

export function RulesEditorSheet({
  open,
  onClose,
  settings,
  onSave,
  readOnly = false,
  minPlayerCount = 1,
  title,
}: {
  open: boolean;
  onClose: () => void;
  settings: MatchSettings;
  onSave?: (next: MatchSettings) => void;
  readOnly?: boolean;
  minPlayerCount?: number;
  title?: string;
}) {
  const { t } = useApp();
  const [draft, setDraft] = useState<MatchSettings>(settings);

  useEffect(() => {
    if (open) setDraft(settings);
  }, [open, settings]);

  return (
    <Sheet open={open} onClose={onClose} title={title ?? t('lobby.rulesTitle')}>
      <MatchRulesEditor value={draft} onChange={setDraft} readOnly={readOnly} minPlayerCount={minPlayerCount} />
      {!readOnly && onSave && (
        <div className="sticky bottom-0 -mx-5 mt-4 border-t border-[#c9a45c]/14 bg-[#171311]/95 px-5 pb-1 pt-3 backdrop-blur">
          <button
            type="button"
            className="btn btn-gold w-full"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
          >
            {t('common.save')}
          </button>
        </div>
      )}
    </Sheet>
  );
}
