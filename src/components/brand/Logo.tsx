import type { SVGProps } from 'react';

/**
 * Original ILLYRIAN OKEY crest: a geometric double-headed eagle forged inside
 * a tile-shaped rounded diamond. Drawn from scratch for this product.
 */
const WING_BLADES = [
  'M55 53 L38 35 L20 29 L29 42 L21 42 L35 52 L52 59 Z',
  'M53 59 L31 53 L12 56 L25 63 L18 66 L35 69 L54 65 Z',
  'M54 65 L33 69 L18 78 L31 77 L28 84 L44 79 L56 70 Z',
  'M56 70 L44 82 L45 91 L52 85 L55 92 L60 79 Z',
];
const NECK_HEAD = 'M58 56 L53 43 L47 36 L40 33 L33 34 L34 39 L39 40 L41 39 L45 47 L52 54 Z';
const BEAK = 'M35 34 L26 39 L35 40 Z';

export function LogoMark({
  size = 96,
  className,
  title = 'ILLYRIAN OKEY',
  ...rest
}: { size?: number; className?: string; title?: string } & Omit<SVGProps<SVGSVGElement>, 'title'>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={title}
      className={className}
      {...rest}
    >
      {/* Tile-shaped crest */}
      <rect x="3" y="3" width="114" height="114" rx="31" fill="#240d10" />
      <rect x="3" y="3" width="114" height="114" rx="31" fill="url(#crestField)" />
      <rect x="3" y="3" width="114" height="114" rx="31" stroke="url(#crestGold)" strokeWidth="2.4" />
      <rect
        x="9.5"
        y="9.5"
        width="101"
        height="101"
        rx="25"
        stroke="#e6cc93"
        strokeOpacity="0.3"
        strokeWidth="1"
      />
      {/* Hidden geometric diamond: the "tile" in the crest */}
      <rect
        x="35"
        y="35"
        width="50"
        height="50"
        rx="6"
        transform="rotate(45 60 60)"
        stroke="#e6cc93"
        strokeOpacity="0.18"
        strokeWidth="1.2"
      />
      {/* Corner studs */}
      <g fill="#e6cc93" fillOpacity="0.55">
        <path d="M16 22 l4 4 -4 4 -4 -4 Z" />
        <path d="M104 22 l4 4 -4 4 -4 -4 Z" />
        <path d="M16 98 l4 4 -4 4 -4 -4 Z" />
        <path d="M104 98 l4 4 -4 4 -4 -4 Z" />
      </g>

      {/* Double-headed eagle */}
      <g transform="translate(0 7)">
        {/* Wings */}
        <g fill="url(#crestGold)">
          {WING_BLADES.map((d, i) => (
            <path key={`l-${i}`} d={d} />
          ))}
          <g transform="translate(120 0) scale(-1 1)">
            {WING_BLADES.map((d, i) => (
              <path key={`r-${i}`} d={d} />
            ))}
          </g>
        </g>
        {/* Necks + heads */}
        <g fill="url(#crestGold)">
          <path d={NECK_HEAD} />
          <path d={BEAK} />
          <g transform="translate(120 0) scale(-1 1)">
            <path d={NECK_HEAD} />
            <path d={BEAK} />
          </g>
        </g>
        {/* Eyes */}
        <circle cx="38.6" cy="36.8" r="1.35" fill="#3a1014" />
        <circle cx="81.4" cy="36.8" r="1.35" fill="#3a1014" />
        {/* Body + shield */}
        <path d="M60 45 L68.5 62 L62.5 79 L60 87 L57.5 79 L51.5 62 Z" fill="#f6e7c8" />
        <path d="M60 54 L64.2 62 L60 72 L55.8 62 Z" fill="#a81c27" />
        {/* Tail feathers */}
        <g fill="url(#crestGold)">
          <path d="M57 80 L51 99 L58.5 92 Z" />
          <path d="M63 80 L69 99 L61.5 92 Z" />
          <path d="M60 84 L63.5 100 L60 104 L56.5 100 Z" />
        </g>
      </g>
      <defs>
        <radialGradient id="crestField" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(52 34) rotate(55) scale(110)">
          <stop stopColor="#7c1e28" />
          <stop offset="0.55" stopColor="#4d141b" />
          <stop offset="1" stopColor="#270c10" />
        </radialGradient>
        <linearGradient id="crestGold" x1="20" y1="18" x2="100" y2="104" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f6e3b7" />
          <stop offset="0.45" stopColor="#d8b36c" />
          <stop offset="1" stopColor="#a17a3b" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** Monochrome eagle glyph used on false-joker tiles and decorations. */
export function EagleGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="14 24 92 82" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className={className}>
      {WING_BLADES.map((d, i) => (
        <path key={`l-${i}`} d={d} />
      ))}
      <g transform="translate(120 0) scale(-1 1)">
        {WING_BLADES.map((d, i) => (
          <path key={`r-${i}`} d={d} />
        ))}
      </g>
      <path d={NECK_HEAD} />
      <path d={BEAK} />
      <g transform="translate(120 0) scale(-1 1)">
        <path d={NECK_HEAD} />
        <path d={BEAK} />
      </g>
      <path d="M60 45 L68.5 62 L62.5 79 L60 87 L57.5 79 L51.5 62 Z" />
      <path d="M57 80 L51 99 L58.5 92 Z" />
      <path d="M63 80 L69 99 L61.5 92 Z" />
      <path d="M60 84 L63.5 100 L60 104 L56.5 100 Z" />
    </svg>
  );
}

export function Wordmark({
  className = '',
  size = 'md',
  stacked = false,
}: {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  stacked?: boolean;
}) {
  const scale =
    size === 'lg'
      ? { top: 'text-[13px] tracking-[0.46em]', bottom: 'text-[56px] tracking-[0.16em]' }
      : size === 'md'
        ? { top: 'text-[9px] tracking-[0.42em]', bottom: 'text-[32px] tracking-[0.17em]' }
        : { top: 'text-[7.5px] tracking-[0.38em]', bottom: 'text-[17px] tracking-[0.16em]' };
  if (stacked) {
    return (
      <div className={`flex flex-col items-center leading-none ${className}`}>
        <span className={`font-sans font-semibold text-[#e6cc93] ${scale.top}`}>ILLYRIAN</span>
        <span className={`font-display font-bold text-[#f4ead9] ${scale.bottom} mt-[2px]`}>OKEY</span>
      </div>
    );
  }
  return (
    <div className={`flex items-baseline gap-[7px] leading-none ${className}`}>
      <span className={`font-sans font-bold text-[#e6cc93] ${size === 'sm' ? 'text-[8px] tracking-[0.32em]' : 'text-[10px] tracking-[0.34em]'}`}>
        ILLYRIAN
      </span>
      <span className={`font-display font-bold text-[#f4ead9] ${size === 'sm' ? 'text-[17px] tracking-[0.12em]' : 'text-[21px] tracking-[0.13em]'}`}>
        OKEY
      </span>
    </div>
  );
}

export function LogoLockup({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <LogoMark size={compact ? 32 : 40} />
      <div className="flex flex-col leading-none">
        <span className={`font-sans font-bold uppercase text-[#e6cc93] ${compact ? 'text-[7.5px] tracking-[0.34em]' : 'text-[8.5px] tracking-[0.36em]'}`}>
          Illyrian
        </span>
        <span className={`font-display font-bold uppercase text-[#f4ead9] ${compact ? 'text-[21px] tracking-[0.13em]' : 'text-[26px] tracking-[0.13em]'} mt-[1px]`}>
          Okey
        </span>
      </div>
    </div>
  );
}
