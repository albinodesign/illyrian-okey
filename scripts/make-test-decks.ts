import fs from 'node:fs';
import path from 'node:path';
import { buildRiggedDeck } from '../tests/unit/helpers';

const STANDARD_WIN = 'R4 R5 R6 B10 B11 B12 B13 K2 Y2 B2 R7 Y7 B7 K7';
const SEVEN_PAIRS = 'R1 R1 R2 R2 R3 R3 B4 B4 B5 B5 Y6 Y6 K9 K9';
const OKEY_WIN = 'B1 B2 B3 Y6 Y7 Y8 Y9 K2 R2 B2 R10 Y10 B10 K10';

const decks = {
  '1': buildRiggedDeck(0, {
    indicator: 'K9', // Okey = K10
    hands: [`${STANDARD_WIN} Y13`, null, null, null],
  }),
  '2': buildRiggedDeck(1, {
    indicator: 'B13', // Okey = B1
    hands: [null, `${SEVEN_PAIRS} Y12`, null, null],
  }),
  '3': buildRiggedDeck(2, {
    indicator: 'R4', // Okey = R5 (false joker also stands for R5)
    hands: [null, null, `${OKEY_WIN} O`, null],
  }),
};

const outDir = path.resolve(process.cwd(), 'tests/e2e/.fixtures');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'decks.json');
fs.writeFileSync(outFile, JSON.stringify(decks));
console.log('wrote', outFile, 'decks', Object.keys(decks));
