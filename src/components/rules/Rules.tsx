'use client';

import { Check, X } from 'lucide-react';
import type { NumberTile, Tile, TileColor } from '../../engine/types';
import { useApp } from '../providers/AppProvider';
import { OkeyTile } from '../game/Tile';
import { EagleGlyph } from '../brand/Logo';

function exampleTile(color: TileColor, number: number, tag = ''): NumberTile {
  return { id: `example-${color}-${number}-${tag}`, kind: 'number', color, number, copy: 0 };
}

const FALSE_JOKER: Tile = { id: 'example-false-joker', kind: 'false-joker', copy: 0 };
const EX_OKEY = { color: 'black' as const, number: 10 };
// Use an Okey face that does not collide with the example tiles below.
const SAFE_OKEY = { color: 'black' as const, number: 10 };

type Lang = 'en' | 'sq';

const QUICK: Record<Lang, Array<{ title: string; body: string }>> = {
  en: [
    {
      title: '1 · Tables for 2, 3 or 4 players',
      body: 'The host picks 2, 3 or 4 players. Every table uses the same 106 tiles and the same 14-tile hand rules: the starter takes 15 tiles, everyone else 14, and the rest form the stock (76 tiles for 2 players, 62 for 3, 48 for 4). Turns simply cycle through the players present.',
    },
    {
      title: '2 · Indicator & Okey',
      body: 'The face-up indicator sets the Okey: the next number up in the same color (13 wraps to 1). The two real Okey tiles are wildcards. The two false jokers are not wild — they always act as the Okey tile.',
    },
    {
      title: '3 · Your turn',
      body: 'The starter discards first without drawing. After that, draw the top stock tile or take the previous player’s discard, then discard one tile. A tile you just took from the discard cannot be discarded back that turn.',
    },
    {
      title: '4 · Melds',
      body: 'Run: 3+ consecutive tiles of one color. 12-13-1 is valid; 13-1-2 is not. Set: 3 or 4 tiles of the same number in different colors. Seven pairs: seven identical pairs. Wildcards fill any tile; false jokers only stand for the Okey.',
    },
    {
      title: '5 · Winning',
      body: 'Discard your 15th tile; if the remaining 14 tiles form valid groups, you win the round. If the stock runs out, the player to move may take the last discard or end the round as a draw.',
    },
    {
      title: '6 · Scoring (Classic 20)',
      body: 'Everyone starts at 20. An ordinary win costs each opponent 2 points; seven pairs or discarding a real Okey costs 4. Bonuses never stack. The match ends when someone reaches 0 or fewer; highest score wins.',
    },
    {
      title: '7 · Organizing tiles',
      body: 'The rack has two rows of fixed slots. Drag a tile to an empty slot to move it, onto another tile to swap them, or between two tiles to insert it and shift the row. Gaps stay exactly where you leave them. Use Color, Number or Manual to sort. Tap Groups, then + or − between tiles to add or close a gap. Your arrangement stays saved for the round.',
    },
    {
      title: '8 · Disconnects',
      body: 'Refresh or switch apps freely — your seat and hand are kept. If a disconnected player’s turn waits 90 seconds, the match ends as abandoned and they are ranked last. Leaving an active match is a forfeit.',
    },
  ],
  sq: [
    {
      title: '1 · Tavolina me 2, 3 ose 4 lojtarë',
      body: 'Pritësi zgjedh 2, 3 ose 4 lojtarë. Çdo tavolinë përdor të njëjtat 106 pllaka dhe të njëjtat rregulla 14-pllakësh: fillestari merr 15 pllaka, të tjerët 14, dhe pjesa tjetër formon pakon (76 pllaka për 2 lojtarë, 62 për 3, 48 për 4). Radha qarkullon thjesht mes lojtarëve të pranishëm.',
    },
    {
      title: '2 · Treguesi & Okey',
      body: 'Pllaka treguese përcakton Okey: numrin pasardhës të së njëjtës ngjyrë (13 kalon në 1). Dy pllakat e vërteta Okey janë xhol. Dy sahte okey nuk janë xhol — ato vlejnë gjithmonë si pllaka Okey.',
    },
    {
      title: '3 · Radha jote',
      body: 'Fillestari hedh i pari pa tërhequr. Më pas, tërhiq pllakën e sipërme të pakos ose merr hedhjen e lojtarit para teje, pastaj hidh një pllakë. Pllaka që sapo more nga hedhja nuk mund të hidhet sërish atë radhë.',
    },
    {
      title: '4 · Kombinimet',
      body: 'Seri: 3+ pllaka të njëpasnjëshme të së njëjtës ngjyrë. 12-13-1 vlen; 13-1-2 nuk vlen. Grup: 3 ose 4 pllaka me të njëjtin numër e ngjyra të ndryshme. Shtatë çifte: shtatë çifte identike. Xholët zëvendësojnë çdo pllakë; sahte okey vlen vetëm si Okey.',
    },
    {
      title: '5 · Fitimi',
      body: 'Hidh pllakën e 15-të; nëse 14 pllakat e mbetura formojnë grupe të vlefshme, fiton raundin. Nëse pakoja mbaron, lojtari me radhë mund të marrë hedhjen e fundit ose ta mbyllë raundin si barazim.',
    },
    {
      title: '6 · Pikët (Klasik 20)',
      body: 'Të gjithë nisin me 20 pikë. Fitore e zakonshme: çdo kundërshtar humb 2 pikë; shtatë çifte ose hedhje e një Okey të vërtetë: 4 pikë. Bonuset nuk mblidhen. Partia mbaron kur dikush zbret në 0 ose më poshtë; fiton pikët më të larta.',
    },
    {
      title: '7 · Organizimi i pllakave',
      body: 'Rafti ka dy rreshta me vende fikse. Zhvendos një pllakë në një vend bosh për ta lëvizur, mbi një pllakë tjetër për t’i ndërruar, ose mes dy pllakave për ta futur dhe për ta shtyrë rreshtin. Hapësirat mbeten pikërisht aty ku i lë. Përdor Ngjyra, Numri ose Manual për t’i renditur. Trokit Grupet dhe më pas + ose − mes pllakave për të shtuar ose mbyllur një hapësirë. Rregullimi yt ruhet për raundin.',
    },
    {
      title: '8 · Shkëputjet',
      body: 'Rifresko ose ndërro aplikacione lirisht — vendi dhe pllakat e tua ruhen. Nëse radha e një lojtari të shkëputur pret 90 sekonda, partia mbyllet si e braktisur dhe ai renditet i fundit. Largimi nga një parti aktive vlen si dorëzim.',
    },
  ],
};

export function QuickRules() {
  const { lang } = useApp();
  return (
    <div className="flex flex-col gap-2.5">
      {QUICK[lang].map((item) => (
        <div key={item.title} className="rounded-2xl border border-[#c9a45c]/14 bg-black/20 px-3.5 py-3">
          <div className="text-[12.5px] font-extrabold text-[#e6cc93]">{item.title}</div>
          <p className="mt-1 text-[12px] leading-relaxed text-[#c9beaf]">{item.body}</p>
        </div>
      ))}
      <p className="px-1 pt-1 text-[10.5px] leading-relaxed text-[#7d7368]">
        {lang === 'sq'
          ? 'Ky është grupi bazë klasik Düz Okey. Okey 101, partneriteti dhe gösterme nuk përfshihen.'
          : 'This is the core Classic (Düz) Okey ruleset. Okey 101, partnerships and gösterme are not included.'}
      </p>
    </div>
  );
}

function RuleCard({
  n,
  title,
  children,
}: {
  n: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="panel rounded-[22px] px-4 py-4">
      <div className="flex items-baseline gap-2.5">
        <span className="font-display text-[22px] font-semibold leading-none text-[#c9a45c]">{n}</span>
        <h2 className="font-display text-[24px] font-semibold leading-tight text-[#f4ead9]">{title}</h2>
      </div>
      <div className="mt-2.5 space-y-2.5 text-[13px] leading-relaxed text-[#c9beaf]">{children}</div>
    </section>
  );
}

function TileRow({ children, label, ok }: { children: React.ReactNode; label: string; ok?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#c9a45c]/12 bg-black/25 px-3 py-2.5">
      {ok !== undefined && (
        <span
          className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${
            ok ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'
          }`}
        >
          {ok ? <Check size={12} strokeWidth={3} /> : <X size={12} strokeWidth={3} />}
        </span>
      )}
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
      <span className="text-[11px] font-semibold text-[#a79c8e]">{label}</span>
    </div>
  );
}

function ScoreTable({ lang }: { lang: Lang }) {
  const content = FULL_TEXT[lang];
  return (
    <div className="overflow-hidden rounded-xl border border-[#c9a45c]/16">
      <table className="w-full text-left text-[12px]">
        <thead className="bg-[#c9a45c]/10 text-[10px] uppercase tracking-[0.12em] text-[#e6cc93]">
          <tr>
            <th className="px-3 py-2 font-bold">{content.tableHead[0]}</th>
            <th className="px-3 py-2 font-bold">{content.tableHead[1]}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#c9a45c]/10">
          {content.scoreRows.map(([a, b]) => (
            <tr key={a}>
              <td className="px-3 py-2 text-[#d8cbb7]">{a}</td>
              <td className="px-3 py-2 font-bold text-[#f4ead9]">{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const FULL_TEXT: Record<
  Lang,
  {
    intro: string;
    sections: Array<{ title: string; body?: string[]; bullets?: string[]; custom?: React.ReactNode }>;
    scoreRows: Array<[string, string]>;
    tableHead: [string, string];
    source: string;
  }
> = {
  en: {
    intro:
      'ILLYRIAN OKEY follows traditional Classic Okey (Düz Okey) for two, three or four players. This page documents the exact ruleset the server enforces, including the documented multi-table adaptation and the decisions where real tables sometimes differ.',
    tableHead: ['Situation', 'Each opponent loses'],
    scoreRows: [
      ['Ordinary win (runs and sets)', '2 points'],
      ['Seven pairs win', '4 points'],
      ['Final discard is a real Okey tile', '4 points'],
      ['Seven pairs + Okey discard', '4 points (largest applies, no stacking)'],
      ['Drawn round (stock exhausted)', '0 points'],
    ],
    source:
      'Rules verified against traditional published Okey rules (Pagat, Wikipedia, Lite Games, Beni Tanı). Pagat and Wikipedia note 2- and 3-player games are possible but leave distribution to the table; the coherent 14/15-hand adaptation above is therefore documented explicitly. Other optional variations are intentionally left out.',
    sections: [
      {
        title: 'The goal',
        body: [
          'Two to four players share 106 physical tiles. Each round, be the first to arrange 14 tiles into valid runs, sets or seven pairs, then discard your 15th tile. The server validates every win independently — there is no declare button and no exposed melds during play.',
        ],
      },
      {
        title: 'Tables for 2, 3 or 4 players',
        bullets: [
          'The host chooses the table size in the lobby: 2 Players, 3 Players or 4 Players. Four players is the traditional game; 2 and 3 players use ILLYRIAN OKEY’s documented adaptation below.',
          'Same hand structure at every table size: the starting player receives 15 tiles, every other active player receives 14. Winning still means discarding your 15th tile with 14 valid tiles remaining.',
          'The rest of the 106-tile deck becomes the stock: 48 tiles with 4 players, 62 with 3 players and 76 with 2 players. The indicator is removed before dealing in every case.',
          'Turn order simply cycles through the active seats counterclockwise. With 3 players the order is A → B → C → A; with 2 players A → B → A. You always take the discard of the player immediately before you.',
          'Scoring is identical: the winner’s score stays unchanged and each of the other active players loses the penalty (one opponent in a 2-player game, two in a 3-player game, three in a 4-player game). Ranking, timers, reconnection and rematch rules are the same.',
          'Published sources agree that Okey is usually played by four but can be played by two or three; they do not standardise a single reduced-player distribution. This product deliberately keeps the classic 14/15-tile hand and adjusts only the stock and the turn cycle, rather than adopting unofficial variants such as 21-tile two-player deals.',
        ],
      },
      {
        title: 'Tiles, indicator and Okey',
        bullets: [
          '106 tiles: 4 colors (red, yellow, blue, black) × numbers 1–13 × 2 physical copies = 104 numbered tiles, plus 2 false jokers.',
          'Every physical tile has a unique identity. Two identical-looking tiles are still two separate copies.',
          'At the start of each round one numbered tile is turned face up as the indicator. It is removed from play (it never enters the stock).',
          'The Okey is the next number in the same color: Blue 9 → Blue 10. A 13 wraps to 1: Red 13 → Red 1.',
          'The two real tiles matching the Okey are wildcards. They can stand for any color and number when completing a run, set or pair.',
          'The two false jokers are NOT unrestricted wildcards. They always act strictly as the current Okey tile (for example, as Red 5 when the Okey is Red 5).',
        ],
        custom: (
          <div className="grid gap-2">
            <div className="flex items-center gap-2.5 rounded-xl border border-[#c9a45c]/12 bg-black/25 px-3 py-2.5">
              <OkeyTile tile={exampleTile('blue', 9)} okey={{ color: 'red', number: 10 }} width={32} />
              <span className="text-[11px] font-bold text-[#a79c8e]">→</span>
              <div className="relative">
                <OkeyTile tile={exampleTile('blue', 10)} okey={{ color: 'blue', number: 10 }} width={32} />
              </div>
              <span className="text-[11.5px] leading-snug text-[#c9beaf]">
                Indicator <strong className="text-[#f4ead9]">Blue 9</strong> → Okey <strong className="text-[#e6cc93]">Blue 10</strong> (wild)
              </span>
            </div>
            <div className="flex items-center gap-2.5 rounded-xl border border-[#c9a45c]/12 bg-black/25 px-3 py-2.5">
              <OkeyTile tile={FALSE_JOKER} okey={{ color: 'blue', number: 10 }} width={32} />
              <span className="text-[11.5px] leading-snug text-[#c9beaf]">
                <strong className="text-[#f4ead9]">False joker</strong> — always counts as the Okey tile (here Blue 10), never any other tile.
              </span>
            </div>
          </div>
        ),
      },
      {
        title: 'The deal and turns',
        bullets: [
          'After shuffling, the starting player receives 15 tiles and every other active player receives 14 each. The remaining tiles (48 with 4 players, 62 with 3, 76 with 2) stay face down in the stock; the indicator sits beside it.',
          'The starting player discards one tile without drawing. If their remaining 14 tiles are already valid, they win immediately.',
          'From then on, play moves counterclockwise. On your turn either draw the top tile of the stock, or take the most recent discard from the player before you, then discard one tile.',
          'You may take the discard even if the stock has tiles left. Only the latest discard is available; older discards are buried.',
          'A tile taken from the discard is locked for that turn: you must discard a different tile. A tile drawn from the stock may be discarded right away.',
          'You cannot pass while stock tiles remain. When the stock is empty, the player to move may take the last discard; if they decline, the round ends as a draw with no score.',
        ],
      },
      {
        title: 'Valid combinations',
        body: ['Every one of the 14 tiles must be used exactly once.'],
        custom: (
          <div className="grid gap-2">
            <TileRow ok label="Run: 3+ consecutive, same color">
              {[4, 5, 6].map((n) => (
                <OkeyTile key={n} tile={exampleTile('red', n)} okey={SAFE_OKEY} width={30} />
              ))}
              <span className="mx-1 text-[#7d7368]">·</span>
              {[9, 10, 11, 12].map((n) => (
                <OkeyTile key={n} tile={exampleTile('blue', n)} okey={SAFE_OKEY} width={30} />
              ))}
            </TileRow>
            <TileRow ok label="12-13-1 is valid (1 played high)">
              {[12, 13, 1].map((n) => (
                <OkeyTile key={n} tile={exampleTile('red', n)} okey={SAFE_OKEY} width={30} />
              ))}
            </TileRow>
            <TileRow ok={false} label="13-1-2 is invalid (no continuation after 1)">
              {[13, 1, 2].map((n) => (
                <OkeyTile key={n} tile={exampleTile('black', n)} okey={SAFE_OKEY} width={30} />
              ))}
            </TileRow>
            <TileRow ok label="Set: 3 or 4 tiles, same number, different colors">
              {(['red', 'blue', 'black'] as TileColor[]).map((c) => (
                <OkeyTile key={c} tile={exampleTile(c, 7)} okey={SAFE_OKEY} width={30} />
              ))}
              <span className="mx-1 text-[#7d7368]">·</span>
              {(['red', 'yellow', 'blue', 'black'] as TileColor[]).map((c) => (
                <OkeyTile key={c} tile={exampleTile(c, 11)} okey={SAFE_OKEY} width={30} />
              ))}
            </TileRow>
            <TileRow ok label="Seven identical pairs (same color and number)">
              {[
                ['red', 1],
                ['red', 2],
                ['red', 3],
                ['blue', 4],
                ['blue', 6],
                ['yellow', 8],
                ['black', 12],
              ].flatMap(([c, n]) => [
                <OkeyTile key={`${c}${n}a`} tile={exampleTile(c as TileColor, n as number, 'a')} okey={SAFE_OKEY} width={25} />,
                <OkeyTile key={`${c}${n}b`} tile={exampleTile(c as TileColor, n as number, 'b')} okey={SAFE_OKEY} width={25} />,
              ])}
            </TileRow>
            <div className="rounded-xl border border-[#c9a45c]/12 bg-black/25 px-3 py-2.5 text-[12px] leading-relaxed text-[#c9beaf]">
              <strong className="text-[#e6cc93]">Wildcards:</strong> a real Okey tile can represent any missing tile in a run or set, extend a combination, or pair
              with any tile (or another wildcard) in seven pairs. A wildcard never duplicates a tile already in the same run. False jokers only replace the Okey tile itself.
              A 1 is low (1-2-3) or high (12-13-1) but a run never continues after a high 1.
            </div>
          </div>
        ),
      },
      {
        title: 'Winning the round',
        bullets: [
          'Winning means your last action — discarding your 15th tile — leaves 14 tiles that can be fully partitioned into runs and sets, or into seven pairs.',
          'Winning with runs and sets is a classic win. Seven pairs is a separate type. If a hand can be read both ways, it is scored as seven pairs.',
          'If the discarded tile is a real Okey tile, the win earns the Okey-discard bonus. A false joker discarded last does not earn that bonus; it is not a real Okey.',
          'After a win, play stops at once, the winning groups are revealed to everyone, and the round is scored.',
        ],
      },
      {
        title: 'Scoring — Classic 20 preset',
        body: [
          'Every player starts with 20 points. The winner’s score is unchanged; every other player loses the penalty shown below. Bonuses never stack: the single largest applicable penalty is charged.',
        ],
        custom: <ScoreTable lang="en" />,
      },
      {
        title: 'Match settings & ending',
        bullets: [
          'The host configures the table in the lobby: number of players (2, 3 or 4), starting points (10–50, step 5), ordinary-win penalty (1–10), seven-pairs penalty (1–10), Okey-discard penalty (1–10), the match end condition, and a round limit (1–30). Changing rules resets everyone’s ready state so all players confirm the new setup.',
          'End conditions: reach zero (ends as soon as any player has 0 or fewer), after rounds (play the set number of rounds regardless of score), or either (whichever comes first).',
          'The match winner is the player with the highest score. Ties are broken by more rounds won, then by lower seat number as a deterministic final fallback.',
          'A drawn round counts toward the round limit but changes no scores. The starting player rotates one seat after every round.',
        ],
      },
      {
        title: 'Disconnects, leaving and timeouts',
        bullets: [
          'The server owns the match. Refreshing the page, switching apps, locking the phone or losing signal does not forfeit your seat or discard tiles.',
          'Reconnect with the same browser session and you return to your exact seat and hand. Other players see an offline badge and connection notices.',
          'In the waiting room, a disconnected seat is held for 5 minutes, then freed. If the host disconnects, host privileges pass to the next connected player after 10 seconds.',
          'During a round, if the player whose turn it is stays disconnected for 90 seconds, the match ends as abandoned: no tiles are auto-played, the disconnected player is ranked last, and remaining players are ranked by current score.',
          'Choosing “Leave table” during an active match is a forfeit and ends the match immediately for everyone. Leaving from the lobby or the results screen simply frees your seat.',
          'All timeouts are configurable by the operator (see deployment docs). The defaults are 5 minutes, 10 seconds and 90 seconds.',
        ],
      },
      {
        title: 'Fair play & omitted variations',
        bullets: [
          'The server shuffles with cryptographically secure randomness, deals private hands, validates every action and sends each player only their own tiles. Commands carry unique IDs so retries cannot duplicate a move.',
          'Not part of this ruleset: Okey 101, partnerships, single-color doubling, claiming the indicator’s twin (gösterme), and auto-play for absent players. Keeping one unambiguous ruleset is deliberate.',
        ],
      },
    ],
  },
  sq: {
    intro:
      'ILLYRIAN OKEY ndjek Okey klasik tradicional (Düz Okey) për dy, tre ose katër lojtarë. Kjo faqe përshkruan rregullat e sakta që zbaton serveri, përfshirë përshtatjen e dokumentuar për tavolina të ndryshme dhe vendimet aty ku tavolinat reale ndryshojnë.',
    tableHead: ['Situata', 'Humb çdo kundërshtar'],
    scoreRows: [
      ['Fitore e zakonshme (seri dhe grupe)', '2 pikë'],
      ['Fitore me shtatë çifte', '4 pikë'],
      ['Hedhja e fundit është pllakë e vërtetë Okey', '4 pikë'],
      ['Shtatë çifte + hedhje Okey', '4 pikë (zbatohet më e madhja, nuk mblidhen)'],
      ['Raund i barazuar (pakoja mbaroi)', '0 pikë'],
    ],
    source:
      'Rregullat janë verifikuar me burime tradicionale të Okey (Pagat, Wikipedia, Lite Games, Beni Tanı). Pagat dhe Wikipedia përmendin se loja me 2 dhe 3 lojtarë është e mundur, por e lënë ndarjen në diskrecionin e tavolinës; prandaj përshtatja koherente 14/15 pllaka dokumentohet shprehimisht më sipër. Variacionet e tjera opsionale janë lënë jashtë qëllimisht.',
    sections: [
      {
        title: 'Qëllimi',
        body: [
          'Dy deri në katër lojtarë ndajnë 106 pllaka fizike. Në çdo raund, bëhu i pari që rendit 14 pllaka në seri, grupe ose shtatë çifte të vlefshme dhe pastaj hidh pllakën e 15-të. Serveri verifikon çdo fitore në mënyrë të pavarur — nuk ka buton “shpallje” dhe as kombinime të hapura gjatë lojës.',
        ],
      },
      {
        title: 'Tavolina me 2, 3 ose 4 lojtarë',
        bullets: [
          'Pritësi zgjedh madhësinë e tavolinës në dhomën e pritjes: 2 Lojtarë, 3 Lojtarë ose 4 Lojtarë. Katër lojtarë është loja tradicionale; 2 dhe 3 lojtarë përdorin përshtatjen e dokumentuar të ILLYRIAN OKEY më poshtë.',
          'E njëjta strukturë dore në çdo tavolinë: lojtari fillestar merr 15 pllaka, çdo lojtar tjetër aktiv merr 14. Fitimi mbetet hedhja e pllakës së 15-të me 14 pllaka të vlefshme të mbetura.',
          'Pjesa tjetër e 106 pllakave formon pakon: 48 pllaka me 4 lojtarë, 62 me 3 lojtarë dhe 76 me 2 lojtarë. Treguesi hiqet para ndarjes në çdo rast.',
          'Radha qarkullon thjesht mes vendeve aktive kundër akrepave të orës. Me 3 lojtarë: A → B → C → A; me 2 lojtarë: A → B → A. Gjithmonë merr hedhjen e lojtarit menjëherë para teje.',
          'Pikët janë të njëjta: pikët e fituesit nuk ndryshojnë dhe çdo lojtar tjetër aktiv humb gjobën (një kundërshtar me 2 lojtarë, dy me 3, tre me 4). Renditja, afatet, rilidhja dhe ndeshja e re janë të njëjta.',
          'Burimet e botuara bien dakord që Okey luhet zakonisht me katër, por mund të luhet edhe me dy ose tre; ato nuk standardizojnë një ndarje të vetme për më pak lojtarë. Ky produkt mban qëllimisht dorën klasike 14/15 pllaka dhe përshtat vetëm pakon e radhën, në vend që të miratojë variante jozyrtare si ndarja me 21 pllaka për dy lojtarë.',
        ],
      },
      {
        title: 'Pllakat, treguesi dhe Okey',
        bullets: [
          '106 pllaka: 4 ngjyra (kuqe, verdhë, blu, e zezë) × numrat 1–13 × 2 kopje fizike = 104 pllaka me numra, plus 2 sahte okey.',
          'Çdo pllakë fizike ka identitet të vetin. Dy pllaka që duken njësoj janë ende dy kopje të ndryshme.',
          'Në fillim të çdo raundi një pllakë me numër kthehet face-up si tregues. Ajo hiqet nga loja (nuk futet kurrë në pako).',
          'Okey është numri pasardhës i së njëjtës ngjyrë: Blu 9 → Blu 10. 13 kalon në 1: Kuq 13 → Kuq 1.',
          'Dy pllakat e vërteta që përputhen me Okey janë xhol. Ato mund të zëvendësojnë çdo ngjyrë e numër për të plotësuar një seri, grup ose çift.',
          'Dy sahte okey NUK janë xhol të lirë. Ato vlejnë gjithmonë rreptësisht si pllaka aktuale Okey (p.sh. si Kuq 5 kur Okey është Kuq 5).',
        ],
        custom: (
          <div className="grid gap-2">
            <div className="flex items-center gap-2.5 rounded-xl border border-[#c9a45c]/12 bg-black/25 px-3 py-2.5">
              <OkeyTile tile={exampleTile('blue', 9)} okey={{ color: 'red', number: 10 }} width={32} />
              <span className="text-[11px] font-bold text-[#a79c8e]">→</span>
              <OkeyTile tile={exampleTile('blue', 10)} okey={{ color: 'blue', number: 10 }} width={32} />
              <span className="text-[11.5px] leading-snug text-[#c9beaf]">
                Treguesi <strong className="text-[#f4ead9]">Blu 9</strong> → Okey <strong className="text-[#e6cc93]">Blu 10</strong> (xhol)
              </span>
            </div>
            <div className="flex items-center gap-2.5 rounded-xl border border-[#c9a45c]/12 bg-black/25 px-3 py-2.5">
              <OkeyTile tile={FALSE_JOKER} okey={{ color: 'blue', number: 10 }} width={32} />
              <span className="text-[11.5px] leading-snug text-[#c9beaf]">
                <strong className="text-[#f4ead9]">Sahte okey</strong> — vlen gjithmonë si pllaka Okey (këtu Blu 10), kurrë si pllakë tjetër.
              </span>
            </div>
          </div>
        ),
      },
      {
        title: 'Ndarja dhe radha',
        bullets: [
          'Pas përzierjes, lojtari i parë merr 15 pllaka dhe çdo lojtar tjetër aktiv merr nga 14. Pllakat e mbetura (48 me 4 lojtarë, 62 me 3, 76 me 2) mbeten face down në pako; treguesi qëndron pranë saj.',
          'Lojtari i parë hedh një pllakë pa tërhequr. Nëse 14 pllakat e mbetura janë tashmë të vlefshme, fiton menjëherë.',
          'Më pas loja ecën kundër akrepave të orës. Në radhën tënde ose tërhiq pllakën e sipërme të pakos, ose merr hedhjen më të fundit të lojtarit para teje, dhe pastaj hidh një pllakë.',
          'Mund ta marrësh hedhjen edhe kur pakoja ka pllaka. Vetëm hedhja më e fundit është në dispozicion; të vjetrat mbeten poshtë.',
          'Pllaka e marrë nga hedhja bllokohet për atë radhë: duhet të hedhësh një pllakë tjetër. Pllaka e tërhequr nga pakoja mund të hidhet menjëherë.',
          'Nuk mund të kalosh radhën ndërsa ka pllaka në pako. Kur pakoja mbaron, lojtari me radhë mund të marrë hedhjen e fundit; nëse nuk e merr, raundi mbyllet si barazim pa pikë.',
        ],
      },
      {
        title: 'Kombinimet e vlefshme',
        body: ['Secila nga 14 pllakat duhet përdorur saktësisht një herë.'],
        custom: (
          <div className="grid gap-2">
            <TileRow ok label="Seri: 3+ të njëpasnjëshme, e njëjta ngjyrë">
              {[4, 5, 6].map((n) => (
                <OkeyTile key={n} tile={exampleTile('red', n)} okey={SAFE_OKEY} width={30} />
              ))}
              <span className="mx-1 text-[#7d7368]">·</span>
              {[9, 10, 11, 12].map((n) => (
                <OkeyTile key={n} tile={exampleTile('blue', n)} okey={SAFE_OKEY} width={30} />
              ))}
            </TileRow>
            <TileRow ok label="12-13-1 vlen (1 lart)">
              {[12, 13, 1].map((n) => (
                <OkeyTile key={n} tile={exampleTile('red', n)} okey={SAFE_OKEY} width={30} />
              ))}
            </TileRow>
            <TileRow ok={false} label="13-1-2 nuk vlen (nuk vazhdon pas 1)">
              {[13, 1, 2].map((n) => (
                <OkeyTile key={n} tile={exampleTile('black', n)} okey={SAFE_OKEY} width={30} />
              ))}
            </TileRow>
            <TileRow ok label="Grup: 3 ose 4 pllaka, i njëjti numër, ngjyra të ndryshme">
              {(['red', 'blue', 'black'] as TileColor[]).map((c) => (
                <OkeyTile key={c} tile={exampleTile(c, 7)} okey={SAFE_OKEY} width={30} />
              ))}
              <span className="mx-1 text-[#7d7368]">·</span>
              {(['red', 'yellow', 'blue', 'black'] as TileColor[]).map((c) => (
                <OkeyTile key={c} tile={exampleTile(c, 11)} okey={SAFE_OKEY} width={30} />
              ))}
            </TileRow>
            <TileRow ok label="Shtatë çifte identike (e njëjta ngjyrë e numër)">
              {[
                ['red', 1],
                ['red', 2],
                ['red', 3],
                ['blue', 4],
                ['blue', 6],
                ['yellow', 8],
                ['black', 12],
              ].flatMap(([c, n]) => [
                <OkeyTile key={`${c}${n}a`} tile={exampleTile(c as TileColor, n as number, 'a')} okey={SAFE_OKEY} width={25} />,
                <OkeyTile key={`${c}${n}b`} tile={exampleTile(c as TileColor, n as number, 'b')} okey={SAFE_OKEY} width={25} />,
              ])}
            </TileRow>
            <div className="rounded-xl border border-[#c9a45c]/12 bg-black/25 px-3 py-2.5 text-[12px] leading-relaxed text-[#c9beaf]">
              <strong className="text-[#e6cc93]">Xholët:</strong> një pllakë e vërtetë Okey zëvendëson çdo pllakë që mungon në seri ose grup, zgjat një kombinim ose bëhet çift me çdo pllakë (ose me xhol tjetër) te shtatë çiftet. Xholi nuk kopjon një pllakë që ndodhet tashmë në të njëjtën seri. Sahte okey zëvendëson vetëm pllakën Okey. 1 përdoret poshtë (1-2-3) ose lart (12-13-1), por seria nuk vazhdon pas 1-së së lartë.
            </div>
          </div>
        ),
      },
      {
        title: 'Fitimi i raundit',
        bullets: [
          'Të fitosh do të thotë që veprimi yt i fundit — hedhja e pllakës së 15-të — lë 14 pllaka që mund të ndahen plotësisht në seri e grupe, ose në shtatë çifte.',
          'Fitimi me seri e grupe është fitore klasike. Shtatë çiftet janë lloj më vete. Nëse një dorë lexohet në të dyja mënyrat, vlerësohet si shtatë çifte.',
          'Nëse pllaka e hedhur është pllakë e vërtetë Okey, fitohet bonusi i hedhjes Okey. Sahte okey e hedhur e fundit nuk e merr këtë bonus; nuk është Okey i vërtetë.',
          'Pas fitores loja ndalon menjëherë, grupet fituese u shfaqen të gjithëve dhe raundi vlerësohet me pikë.',
        ],
      },
      {
        title: 'Pikët — parazgjedhja Klasik 20',
        body: [
          'Secili lojtar nis me 20 pikë. Pikët e fituesit nuk ndryshojnë; çdo lojtar tjetër humb gjobën e tabelës. Bonuset nuk mblidhen: zbatohet vetëm gjoba më e madhe e vlefshme.',
        ],
        custom: <ScoreTable lang="sq" />,
      },
      {
        title: 'Cilësimet e ndeshjes dhe mbarimi',
        bullets: [
          'Pritësi konfiguron tavolinën në dhomën e pritjes: numrin e lojtarëve (2, 3 ose 4), pikët fillestare (10–50, hap 5), gjobën e fitores së zakonshme (1–10), të shtatë çifteve (1–10), të hedhjes Okey (1–10), kushtin e mbarimit dhe kufirin e raundeve (1–30). Ndryshimi i rregullave rivendos statusin “gati” që të gjithë ta konfirmojnë rregullimin e ri.',
          'Kushtet e mbarimit: në zero (mbaron sapo një lojtar ka 0 ose më pak), pas raundeve (luhen numri i caktuar i raundeve pavarësisht pikëve), ose të dyja (cila të ndodhë e para).',
          'Fituesi i ndeshjes është lojtari me pikët më të larta. Barazimet zgjidhen me më shumë raunde të fituara, pastaj me numrin më të vogël të vendit si rregull përfundimtar.',
          'Raundi i barazuar numërohet në kufirin e raundeve, por nuk ndryshon pikët. Lojtari fillestar rrotullohet një vend pas çdo raundi.',
        ],
      },
      {
        title: 'Shkëputjet, largimi dhe afatet',
        bullets: [
          'Serveri zotëron ndeshjen. Rifreskimi i faqes, ndërrimi i aplikacionit, kyçja e telefonit ose humbja e sinjalit nuk të heq vendin dhe nuk hedh pllaka.',
          'Rilidhu me të njëjtin sesion shfletuesi dhe kthehesh te vendi e dora e saktë. Të tjerët shohin shenjën “Jashtë linje” dhe njoftimet e lidhjes.',
          'Në dhomen e pritjes, vendi i shkëputur mbahet 5 minuta, pastaj lirohet. Nëse shkëputet pritësi, privilegjet e pritësit kalojnë te lojtari i radhës i lidhur pas 10 sekondash.',
          'Gjatë raundit, nëse lojtari me radhë mbetet i shkëputur 90 sekonda, ndeshja mbyllet si e braktisur: asnjë pllakë nuk luhet automatikisht, lojtari i shkëputur renditet i fundit dhe të tjerët sipas pikëve aktuale.',
          'Zgjedhja “Largohu nga tavolina” gjatë një ndeshjeje aktive vlen si dorëzim dhe e mbyll ndeshjen menjëherë për të gjithë. Largimi nga dhoma e pritjes ose nga rezultatet thjesht liron vendin.',
          'Të gjitha afatet konfigurohen nga operatori (shih dokumentacionin). Parazgjedhjet: 5 minuta, 10 sekonda dhe 90 sekonda.',
        ],
      },
      {
        title: 'Loja e ndershme dhe variacionet e përjashtuara',
        bullets: [
          'Serveri përzien me rastësi kriptografike, ndan dorat private, verifikon çdo veprim dhe i dërgon secilit vetëm pllakat e veta. Komandat kanë ID unike që përsëritja të mos dyfishojë lëvizjen.',
          'Nuk janë pjesë e këtyre rregullave: Okey 101, partneriteti, dyfishimi për një ngjyrë, shpallja e binjakut të treguesit (gösterme) dhe loja automatike për lojtarët që mungojnë. Një grup i vetëm e i qartë rregullash është zgjedhur me qëllim.',
        ],
      },
    ],
  },
};

export function FullRules() {
  const { lang, t } = useApp();
  const content = FULL_TEXT[lang];
  return (
    <div className="flex flex-col gap-3 pb-8">
      <p className="text-[13px] leading-relaxed text-[#b7ab9b]">{content.intro}</p>
      {content.sections.map((section, index) => (
        <RuleCard key={section.title} n={String(index + 1)} title={section.title}>
          {section.body?.map((paragraph) => (
            <p key={paragraph.slice(0, 24)}>{paragraph}</p>
          ))}
          {section.bullets && (
            <ul className="space-y-2">
              {section.bullets.map((bullet) => (
                <li key={bullet.slice(0, 30)} className="flex gap-2.5">
                  <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rotate-45 rounded-[1px] bg-[#c9a45c]" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          )}
          {section.custom}
        </RuleCard>
      ))}
      <p className="px-2 pt-2 text-[10.5px] leading-relaxed text-[#7d7368]">{content.source}</p>
      <div className="flex items-center justify-center gap-2 pt-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#7d7368]">
        <EagleGlyph className="h-4 w-5 text-[#c9a45c]/70" />
        {t('brand.name')}
      </div>
    </div>
  );
}
