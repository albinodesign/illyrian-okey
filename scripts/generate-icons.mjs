import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const outDir = path.resolve(process.cwd(), 'public/icons');
fs.mkdirSync(outDir, { recursive: true });

// Authentic double-headed eagle from the Albanian flag (public domain, Wikimedia Commons).
const eagle = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/components/brand/eaglePaths.json'), 'utf8'));
const eagleFill = (fill) =>
  `<g transform="translate(-29.3 -1) scale(0.256)" fill="${fill}"><path d="${eagle.halfPath}"/><path d="${eagle.halfPath}" transform="matrix(-1 0 0 1 700 0)"/></g>`;

function iconSvg({ maskable = false } = {}) {
  const scale = maskable ? 0.60 : 1;
  const offset = (120 - 120 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 120 120">
    <defs>
      <radialGradient id="appBg" gradientUnits="userSpaceOnUse" cx="60" cy="28" r="112">
        <stop stop-color="#6b1b25"/><stop offset="0.55" stop-color="#2a0e12"/><stop offset="1" stop-color="#0d0b0a"/>
      </radialGradient>
      <radialGradient id="crestField" gradientUnits="userSpaceOnUse" cx="60" cy="34" r="86">
        <stop stop-color="#8f2632"/><stop offset="0.55" stop-color="#571720"/><stop offset="1" stop-color="#2c0d11"/>
      </radialGradient>
      <linearGradient id="crestGold" x1="14" y1="10" x2="106" y2="110" gradientUnits="userSpaceOnUse">
        <stop stop-color="#f9e9c4"/><stop offset="0.42" stop-color="#ddb972"/><stop offset="1" stop-color="#a47b3d"/>
      </linearGradient>
      <linearGradient id="eagleGold" x1="190" y1="90" x2="510" y2="410" gradientUnits="userSpaceOnUse">
        <stop stop-color="#fbeccb"/><stop offset="0.45" stop-color="#e2be78"/><stop offset="1" stop-color="#b08749"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" fill="url(#appBg)"/>
    <g transform="translate(${offset} ${offset}) scale(${scale})">
      <rect x="3" y="3" width="114" height="114" rx="29" fill="#1a090b"/>
      <rect x="4.4" y="4.4" width="111.2" height="111.2" rx="27.6" fill="url(#crestField)" stroke="url(#crestGold)" stroke-width="2.3"/>
      <rect x="10.3" y="10.3" width="99.4" height="99.4" rx="22.4" fill="none" stroke="#f4ddb0" stroke-opacity="0.26" stroke-width="1"/>
      ${eagleFill('url(#eagleGold)')}
    </g>
  </svg>`;
}

const icon = Buffer.from(iconSvg());
const maskable = Buffer.from(iconSvg({ maskable: true }));

await sharp(icon).resize(192, 192).png().toFile(path.join(outDir, 'icon-192.png'));
await sharp(icon).resize(512, 512).png().toFile(path.join(outDir, 'icon-512.png'));
await sharp(maskable).resize(512, 512).png().toFile(path.join(outDir, 'maskable-512.png'));
await sharp(icon).resize(180, 180).png().toFile(path.join(outDir, 'apple-touch-icon.png'));
await sharp(icon).resize(32, 32).png().toFile(path.join(outDir, 'favicon-32.png'));

const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="ogbg" gradientUnits="userSpaceOnUse" cx="600" cy="130" r="760">
      <stop stop-color="#641923"/><stop offset="0.55" stop-color="#1b0c0e"/><stop offset="1" stop-color="#0d0b0a"/>
    </radialGradient>
    <radialGradient id="crestField" gradientUnits="userSpaceOnUse" cx="60" cy="34" r="86">
      <stop stop-color="#8f2632"/><stop offset="0.55" stop-color="#571720"/><stop offset="1" stop-color="#2c0d11"/>
    </radialGradient>
    <linearGradient id="crestGold" x1="14" y1="10" x2="106" y2="110" gradientUnits="userSpaceOnUse">
      <stop stop-color="#f9e9c4"/><stop offset="0.42" stop-color="#ddb972"/><stop offset="1" stop-color="#a47b3d"/>
    </linearGradient>
    <linearGradient id="eagleGold" x1="190" y1="90" x2="510" y2="410" gradientUnits="userSpaceOnUse">
      <stop stop-color="#fbeccb"/><stop offset="0.45" stop-color="#e2be78"/><stop offset="1" stop-color="#b08749"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#ogbg)"/>
  <g transform="translate(444 54) scale(2.6)">
    <rect x="3" y="3" width="114" height="114" rx="29" fill="#1a090b"/>
    <rect x="4.4" y="4.4" width="111.2" height="111.2" rx="27.6" fill="url(#crestField)" stroke="url(#crestGold)" stroke-width="2.3"/>
    <rect x="10.3" y="10.3" width="99.4" height="99.4" rx="22.4" fill="none" stroke="#f4ddb0" stroke-opacity="0.26" stroke-width="1"/>
    ${eagleFill('url(#eagleGold)')}
  </g>
  <text x="600" y="486" text-anchor="middle" font-family="Georgia, serif" font-size="26" letter-spacing="11" fill="#e6cc93">ILLYRIAN</text>
  <text x="600" y="558" text-anchor="middle" font-family="Georgia, serif" font-weight="bold" font-size="72" letter-spacing="12" fill="#f4ead9">OKEY</text>
  <text x="600" y="602" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="15" letter-spacing="3" fill="#a79c8e">ONE TABLE. YOUR FRIENDS. ONE WINNER.</text>
</svg>`;
await sharp(Buffer.from(ogSvg)).png().toFile(path.resolve(process.cwd(), 'public/og-image.png'));

console.log('Icons and OG image regenerated from the authentic eagle crest.');
