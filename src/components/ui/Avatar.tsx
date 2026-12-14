'use client';

import { Check } from 'lucide-react';

interface AvatarDef {
  name: string;
  background: string;
  foreground: string;
  path: React.ReactNode;
}

export const AVATARS: AvatarDef[] = [
  {
    name: 'Illyrian diamond',
    background: 'linear-gradient(145deg, #7b1e29 0%, #3d1016 100%)',
    foreground: '#f3ddb0',
    path: (
      <>
        <path d="M12 3 21 12 12 21 3 12Z" />
        <path d="M12 8 16 12 12 16 8 12Z" />
      </>
    ),
  },
  {
    name: 'Sun of the south',
    background: 'linear-gradient(145deg, #6b4a17 0%, #33220b 100%)',
    foreground: '#fbe9c0',
    path: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
      </>
    ),
  },
  {
    name: 'Stone tower',
    background: 'linear-gradient(145deg, #2f4654 0%, #14222b 100%)',
    foreground: '#e8ddc8',
    path: (
      <>
        <path d="M5 21V8h3v2h3V8h2v2h3V8h3v13Z" />
        <path d="M10.5 21v-4.5a1.5 1.5 0 0 1 3 0V21" />
      </>
    ),
  },
  {
    name: 'Morning star',
    background: 'linear-gradient(145deg, #3d2a5c 0%, #1c122e 100%)',
    foreground: '#f1d796',
    path: (
      <>
        <path d="M12 2.8 14.4 9.6 21.2 12 14.4 14.4 12 21.2 9.6 14.4 2.8 12 9.6 9.6Z" />
        <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
      </>
    ),
  },
  {
    name: 'Eagle wing',
    background: 'linear-gradient(145deg, #7a3a16 0%, #35170a 100%)',
    foreground: '#f9e2b5',
    path: (
      <>
        <path d="M4 18c5.5-.6 10-3.6 13-9 .6 2.2.2 4.2-1 6 1.8-.3 3.2-1.2 4.3-2.6-.3 4.5-3.3 8.3-8.4 9.2-3 .5-6-.2-8.9-1.6Z" />
        <path d="M7.5 11.2c3.4-.7 6-2.6 7.8-5.4" />
      </>
    ),
  },
  {
    name: 'Flame',
    background: 'linear-gradient(145deg, #8a2020 0%, #421011 100%)',
    foreground: '#ffe0a8',
    path: (
      <>
        <path d="M12 2.8c1 3 4.2 4.8 4.2 9.2A4.2 4.2 0 0 1 12 16.2 4.2 4.2 0 0 1 7.8 12c0-1.8.9-3.1 1.7-4.4.1 1.5.8 2.4 1.5 2.9-.2-2.8.1-5.2 1-7.7Z" />
        <path d="M8 17.5h8" />
      </>
    ),
  },
  {
    name: 'Highland peaks',
    background: 'linear-gradient(145deg, #1f5546 0%, #0e2a23 100%)',
    foreground: '#e9dcbf',
    path: (
      <>
        <path d="M2.5 19 8.5 8l3.2 5.5L14 10l7.5 9Z" />
        <path d="m6.6 12 1.9-3.4L10.3 12" />
      </>
    ),
  },
  {
    name: 'Illyrian knot',
    background: 'linear-gradient(145deg, #4a3a2a 0%, #221a12 100%)',
    foreground: '#eed7a4',
    path: (
      <>
        <path d="M7 12 12 7l5 5-5 5Z" />
        <path d="M12 3.5 20.5 12 12 20.5 3.5 12Z" />
      </>
    ),
  },
];

export function Avatar({
  avatarId,
  size = 40,
  className = '',
  label,
}: {
  avatarId: number;
  size?: number;
  className?: string;
  label?: string;
}) {
  const avatar = AVATARS[((avatarId % AVATARS.length) + AVATARS.length) % AVATARS.length]!;
  return (
    <span
      className={`avatar-medallion ${className}`}
      style={{ width: size, height: size, background: avatar.background, color: avatar.foreground }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {avatar.path}
      </svg>
    </span>
  );
}

export function AvatarPicker({
  value,
  onChange,
  size = 44,
  label,
}: {
  value: number;
  onChange: (id: number) => void;
  size?: number;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-4 gap-2.5 sm:grid-cols-8">
      {AVATARS.map((avatar, index) => {
        const selected = index === value;
        return (
          <button
            key={avatar.name}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={avatar.name}
            onClick={() => onChange(index)}
            className="relative mx-auto flex items-center justify-center rounded-full transition-transform active:scale-95"
            style={{
              width: size + 10,
              height: size + 10,
              boxShadow: selected ? '0 0 0 2px #0d0b0a, 0 0 0 4px #d8b36c' : 'none',
            }}
          >
            <Avatar avatarId={index} size={size} />
            {selected && (
              <span className="absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] place-items-center rounded-full bg-gradient-to-b from-[#ecd39c] to-[#c9a45c] text-[#1b130b] shadow">
                <Check size={11} strokeWidth={3} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
