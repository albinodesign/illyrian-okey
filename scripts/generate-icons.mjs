import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const outDir = path.resolve(process.cwd(), 'public/icons');
fs.mkdirSync(outDir, { recursive: true });

const WING_BLADES = [
  'M55 53 L38 35 L20 29 L29 42 L21 42 L35 52 L52 59 Z',
  'M53 59 L31 53 L12 56 L25 63 L18 66 L35 69 L54 65 Z',
  'M54 65 L33 69 L18 78 L31 77 L28 84 L44 79 L56 70 Z',
  'M56 70 L44 82 L45 91 L52 85 L55 92 L60 79 Z',
];
const NECK_HEAD = 'M58 56 L53 43 L47 36 L40 33 L33 34 L34 39 L39 40 L41 39 L45 47 L52 54 Z';
const BEAK = 'M35 34 L26 39 L35 40 Z';

// Canonical vector crest used for all generated icons.
function canonicalSvg({ maskable = false } = {}) {
  const scale = maskable ? 0.64 : 1;
  const translate = (120 - 120 * scale) / 2;
  const wings = WING_BLADES.map((d) => `<path d="${d}"/>`).join('');
  const eagle = `
    <g transform="translate(0 7)">
      <g fill="url(#crestGold)">
        ${wings}
        <g transform="translate(120 0) scale(-1 1)">${wings}</g>
        <path d="${NECK_HEAD}"/><path d="${BEAK}"/>
        <g transform="translate(120 0) scale(-1 1)"><path d="${NECK_HEAD}"/><path d="${BEAK}"/></g>
      </g>
      <circle cx="38.6" cy="36.8" r="1.35" fill="#3a1014"/>
      <circle cx="81.4" cy="36.8" r="1.35" fill="#3a1014"/>
      <path d="M60 45 L68.5 62 L62.5 79 L60 87 L57.5 79 L51.5 62 Z" fill="#f6e7c8"/>
      <path d="M60 54 L64.2 62 L60 72 L55.8 62 Z" fill="#a81c27"/>
      <g fill="url(#crestGold)">
        <path d="M57 80 L51 99 L58.5 92 Z"/>
        <path d="M63 80 L69 99 L61.5 92 Z"/>
        <path d="M60 84 L63.5 100 L60 104 L56.5 100 Z"/>
      </g>
    </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 120 120">
    <defs>
      <radialGradient id="appBg" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(44 28) rotate(55) scale(150)">
        <stop stop-color="#581821"/>
        <stop offset="0.55" stop-color="#1e0c0e"/>
        <stop offset="1" stop-color="#0d0b0a"/>
      </radialGradient>
      <radialGradient id="crestField" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(52 34) rotate(55) scale(110)">
        <stop stop-color="#8a222d"/>
        <stop offset="0.55" stop-color="#4d141b"/>
        <stop offset="1" stop-color="#270c10"/>
      </radialGradient>
      <linearGradient id="crestGold" x1="20" y1="18" x2="100" y2="104" gradientUnits="userSpaceOnUse">
        <stop stop-color="#f6e3b7"/>
        <stop offset="0.45" stop-color="#d8b36c"/>
        <stop offset="1" stop-color="#a17a3b"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" fill="url(#appBg)"/>
    <g opacity="${maskable ? 0.14 : 0.22}" stroke="#e6cc93" fill="none" stroke-width="0.7">
      <path d="M0 16 8 16M112 16 120 16M0 104 8 104M112 104 120 104"/>
      <path d="M4 22 10 28M116 22 110 28M4 98 10 92M116 98 110 92"/>
    </g>
    <g transform="translate(${translate} ${translate}) scale(${scale})">
      <rect x="3" y="3" width="114" height="114" rx="31" fill="#240d10"/>
      <rect x="3" y="3" width="114" height="114" rx="31" fill="url(#crestField)"/>
      <rect x="3" y="3" width="114" height="114" rx="31" stroke="url(#crestGold)" stroke-width="2.4"/>
      <rect x="9.5" y="9.5" width="101" height="101" rx="25" stroke="#e6cc93" stroke-opacity="0.3" stroke-width="1"/>
      <rect x="35" y="35" width="50" height="50" rx="6" transform="rotate(45 60 60)" stroke="#e6cc93" stroke-opacity="0.18" stroke-width="1.2"/>
      <g fill="#e6cc93" fill-opacity="0.55">
        <path d="M16 22 l4 4 -4 4 -4 -4 Z"/><path d="M104 22 l4 4 -4 4 -4 -4 Z"/>
        <path d="M16 98 l4 4 -4 4 -4 -4 Z"/><path d="M104 98 l4 4 -4 4 -4 -4 Z"/>
      </g>
      ${eagle}
    </g>
  </svg>`;
}

const icon = Buffer.from(canonicalSvg());
const maskable = Buffer.from(canonicalSvg({ maskable: true }));

await sharp(icon).resize(192, 192).png().toFile(path.join(outDir, 'icon-192.png'));
await sharp(icon).resize(512, 512).png().toFile(path.join(outDir, 'icon-512.png'));
await sharp(maskable).resize(512, 512).png().toFile(path.join(outDir, 'maskable-512.png'));
await sharp(icon).resize(180, 180).png().toFile(path.join(outDir, 'apple-touch-icon.png'));
await sharp(icon).resize(32, 32).png().toFile(path.join(outDir, 'favicon-32.png'));

// OG image (1200x630) with wordmark.
const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="ogbg" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(600 260) rotate(90) scale(520 760)">
      <stop stop-color="#5a1821"/><stop offset="0.55" stop-color="#1c0d0f"/><stop offset="1" stop-color="#0d0b0a"/>
    </radialGradient>
    <radialGradient id="crestField" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(52 34) rotate(55) scale(110)">
      <stop stop-color="#8a222d"/><stop offset="0.55" stop-color="#4d141b"/><stop offset="1" stop-color="#270c10"/>
    </radialGradient>
    <linearGradient id="crestGold" x1="20" y1="18" x2="100" y2="104" gradientUnits="userSpaceOnUse">
      <stop stop-color="#f6e3b7"/><stop offset="0.45" stop-color="#d8b36c"/><stop offset="1" stop-color="#a17a3b"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#ogbg)"/>
  <g transform="translate(438 66) scale(2.7)">
    <rect x="3" y="3" width="114" height="114" rx="31" fill="#240d10"/>
    <rect x="3" y="3" width="114" height="114" rx="31" fill="url(#crestField)"/>
    <rect x="3" y="3" width="114" height="114" rx="31" stroke="url(#crestGold)" stroke-width="2.4"/>
    <rect x="9.5" y="9.5" width="101" height="101" rx="25" stroke="#e6cc93" stroke-opacity="0.3" stroke-width="1"/>
    <rect x="35" y="35" width="50" height="50" rx="6" transform="rotate(45 60 60)" stroke="#e6cc93" stroke-opacity="0.18" stroke-width="1.2"/>
    <g transform="translate(0 7)">
      <g fill="url(#crestGold)">
        ${WING_BLADES.map((d) => `<path d="${d}"/>`).join('')}
        <g transform="translate(120 0) scale(-1 1)">${WING_BLADES.map((d) => `<path d="${d}"/>`).join('')}</g>
        <path d="${NECK_HEAD}"/><path d="${BEAK}"/>
        <g transform="translate(120 0) scale(-1 1)"><path d="${NECK_HEAD}"/><path d="${BEAK}"/></g>
      </g>
      <circle cx="38.6" cy="36.8" r="1.35" fill="#3a1014"/><circle cx="81.4" cy="36.8" r="1.35" fill="#3a1014"/>
      <path d="M60 45 L68.5 62 L62.5 79 L60 87 L57.5 79 L51.5 62 Z" fill="#f6e7c8"/>
      <path d="M60 54 L64.2 62 L60 72 L55.8 62 Z" fill="#a81c27"/>
      <g fill="url(#crestGold)"><path d="M57 80 L51 99 L58.5 92 Z"/><path d="M63 80 L69 99 L61.5 92 Z"/><path d="M60 84 L63.5 100 L60 104 L56.5 100 Z"/></g>
    </g>
  </g>
  <text x="600" y="482" text-anchor="middle" font-family="Georgia, serif" font-size="26" letter-spacing="11" fill="#e6cc93">ILLYRIAN</text>
  <text x="600" y="556" text-anchor="middle" font-family="Georgia, serif" font-weight="bold" font-size="72" letter-spacing="12" fill="#f4ead9">OKEY</text>
  <text x="600" y="602" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="16" letter-spacing="3" fill="#a79c8e">ONE TABLE. FOUR PLAYERS. ONE WINNER.</text>
</svg>`;
await sharp(Buffer.from(ogSvg)).png().toFile(path.resolve(process.cwd(), 'public/og-image.png'));

console.log('Icons generated in public/icons');
