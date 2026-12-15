import type { SVGProps } from 'react';
import eagle from './eaglePaths.json';

/**
 * ILLYRIAN OKEY brand mark.
 *
 * The eagle is the authentic double-headed eagle from the national flag of
 * Albania (public domain, Wikimedia Commons — see eaglePaths.json), rendered
 * in antique gold inside an original tile-shaped crest. The heraldic artwork
 * is not AI-traced; the crest container and typography are custom for this
 * product.
 */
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
      <defs>
        <radialGradient id="lo-field" gradientUnits="userSpaceOnUse" cx="60" cy="34" r="86">
          <stop offset="0" stopColor="#8f2632" />
          <stop offset="0.55" stopColor="#571720" />
          <stop offset="1" stopColor="#2c0d11" />
        </radialGradient>
        <linearGradient id="lo-gold" x1="14" y1="10" x2="106" y2="110" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f9e9c4" />
          <stop offset="0.42" stopColor="#ddb972" />
          <stop offset="1" stopColor="#a47b3d" />
        </linearGradient>
        <linearGradient id="lo-eagle" x1="190" y1="90" x2="510" y2="410" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fbeccb" />
          <stop offset="0.45" stopColor="#e2be78" />
          <stop offset="1" stopColor="#b08749" />
        </linearGradient>
      </defs>

      {/* Tile-shaped crest */}
      <rect x="3" y="3" width="114" height="114" rx="29" fill="#1a090b" />
      <rect x="4.4" y="4.4" width="111.2" height="111.2" rx="27.6" fill="url(#lo-field)" stroke="url(#lo-gold)" strokeWidth="2.3" />
      <rect x="10.3" y="10.3" width="99.4" height="99.4" rx="22.4" fill="none" stroke="#f4ddb0" strokeOpacity="0.26" strokeWidth="1" />
      <path d="M28 11.2h64" stroke="#fff3d8" strokeOpacity="0.2" strokeWidth="1" strokeLinecap="round" />

      {/* Authentic double-headed eagle, centred in the tile */}
      <g transform="translate(-29.3 -1) scale(0.256)" fill="url(#lo-eagle)">
        <path d={eagle.halfPath} />
        <path d={eagle.halfPath} transform="matrix(-1 0 0 1 700 0)" />
      </g>
    </svg>
  );
}

/** Monochrome authentic eagle used on false-joker tiles and ornaments. */
export function EagleGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox={eagle.eagleViewBox}
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <path d={eagle.halfPath} />
      <path d={eagle.halfPath} transform="matrix(-1 0 0 1 700 0)" />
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
