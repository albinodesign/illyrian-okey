import { build } from 'esbuild';
import fs from 'node:fs';

fs.mkdirSync('dist-server', { recursive: true });

await build({
  entryPoints: ['server/main.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: 'dist-server/main.mjs',
  packages: 'external',
  sourcemap: false,
  logLevel: 'info',
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
});

console.log('Server bundle built at dist-server/main.mjs');
