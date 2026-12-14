'use client';

import { AvatarPicker } from './Avatar';
import { useApp } from '../providers/AppProvider';

export function ProfileFields({
  name,
  onNameChange,
  avatarId,
  onAvatarChange,
  nameError,
  disabled = false,
  autoFocus = false,
}: {
  name: string;
  onNameChange: (value: string) => void;
  avatarId: number;
  onAvatarChange: (value: number) => void;
  nameError?: string | null;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const { t } = useApp();
  return (
    <div className="flex flex-col gap-5">
      <div>
        <label htmlFor="player-name" className="field-label">
          {t('create.nameLabel')}
        </label>
        <input
          id="player-name"
          name="name"
          type="text"
          className="text-input"
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          placeholder={t('create.namePlaceholder')}
          maxLength={32}
          autoComplete="nickname"
          autoCapitalize="words"
          enterKeyHint="done"
          spellCheck={false}
          aria-invalid={nameError ? 'true' : undefined}
          aria-describedby={nameError ? 'player-name-error' : undefined}
          disabled={disabled}
          autoFocus={autoFocus}
        />
        {nameError && (
          <p id="player-name-error" role="alert" className="mt-2 text-[12px] font-semibold text-[#ffb4b4]">
            {nameError}
          </p>
        )}
      </div>
      <div>
        <div className="field-label">{t('create.avatarLabel')}</div>
        <AvatarPicker
          value={avatarId}
          onChange={onAvatarChange}
          label={t('create.avatarLabel')}
        />
      </div>
    </div>
  );
}
