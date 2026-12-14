import type { CSSProperties } from 'react';
import type { NumberTile, Tile, TileFace } from '../../engine/types';
import { isWild } from '../../lib/ui';
import { EagleGlyph } from '../brand/Logo';

export function tileBoxStyle(width: number): CSSProperties {
  return {
    '--tw': `${width}px`,
    '--th': `${Math.round((width / 0.7) * 100) / 100}px`,
  } as CSSProperties;
}

function WildStar() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 1.6c.7 4.7 2.6 7.5 6.9 8.6l3.5 1.8-3.5 1.8c-4.3 1.1-6.2 3.9-6.9 8.6-.7-4.7-2.6-7.5-6.9-8.6L1.6 12l3.5-1.8C9.4 9.1 11.3 6.3 12 1.6Z" />
    </svg>
  );
}

export function physicalTileLabel(tile: Tile, okey: TileFace, t: (k: string, v?: Record<string, string | number>) => string): string {
  if (tile.kind === 'false-joker') {
    return t('game.tileFalse', {
      face: `${t(`color.${okey.color}`)} ${okey.number}`,
    });
  }
  const base = `${t(`color.${tile.color}`)} ${tile.number}`;
  return isWild(tile, okey) ? `${base}, ${t('game.tileWild')}` : base;
}

/**
 * Premium physical Okey tile. Purely presentational; interactive wrappers
 * (rack buttons, pile buttons) provide semantics and labels.
 */
export function OkeyTile({
  tile,
  okey,
  width = 42,
  className = '',
  forceWild = false,
}: {
  tile: Tile;
  okey?: TileFace;
  width?: number;
  className?: string;
  forceWild?: boolean;
}) {
  const style = tileBoxStyle(width);
  if (tile.kind === 'false-joker') {
    const face = okey;
    return (
      <span
        className={`okey-tile ${className}`}
        style={style}
        data-kind="false-joker"
        data-wild="true"
        aria-hidden="true"
      >
        <span className="fj-inner">
          <EagleGlyph />
          {face && (
            <span className="fj-label">
              <span className="fj-dot" data-color={face.color} />
              {face.number}
            </span>
          )}
        </span>
      </span>
    );
  }
  const wild = forceWild || (okey ? isWild(tile, okey) : false);
  return (
    <span
      className={`okey-tile ${className}`}
      style={style}
      data-kind="number"
      data-color={tile.color}
      data-wild={wild ? 'true' : 'false'}
      aria-hidden="true"
    >
      <span className="tile-pip" />
      <span className="tile-number">{tile.number}</span>
      <span className="tile-pip-bottom" />
      {wild && (
        <span className="tile-wild-badge">
          <WildStar />
        </span>
      )}
    </span>
  );
}

export function OkeyTileBack({ width = 42, className = '' }: { width?: number; className?: string }) {
  return <span className={`tile-back ${className}`} style={tileBoxStyle(width)} aria-hidden="true" />;
}

export function faceTile(face: TileFace, idSuffix = 'face'): NumberTile {
  return {
    id: `__${idSuffix}__${face.color}-${face.number}`,
    kind: 'number',
    color: face.color,
    number: face.number,
    copy: 0,
  };
}
