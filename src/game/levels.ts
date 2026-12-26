import {
  ARENA_WIDTH,
  BRICK_COLS,
  BRICK_GAP,
  BRICK_HEIGHT,
  BRICK_ROW_PALETTE,
  BRICK_SIDE_MARGIN,
  BRICK_TOP_OFFSET,
  COLORS,
} from './constants';
import type { Brick, BrickKind } from './types';

let nextBrickId = 1;

export function getBrickWidth(): number {
  const usable = ARENA_WIDTH - BRICK_SIDE_MARGIN * 2 - BRICK_GAP * (BRICK_COLS - 1);
  return usable / BRICK_COLS;
}

export function createBrick(
  col: number,
  row: number,
  kind: BrickKind,
  hpOverride?: number,
  colorOverride?: { color: string; glow: string },
  isBossDrone = false
): Brick {
  const w = getBrickWidth();
  const x = BRICK_SIDE_MARGIN + col * (w + BRICK_GAP);
  const y = BRICK_TOP_OFFSET + row * (BRICK_HEIGHT + BRICK_GAP);
  const palette = colorOverride ?? BRICK_ROW_PALETTE[row % BRICK_ROW_PALETTE.length];

  let hp = hpOverride ?? 1;
  let points = 100;
  let color = palette.color;
  let glow = palette.glow;

  if (kind === 'armored') {
    hp = hpOverride ?? 2;
    points = 180;
    color = hp >= 3 ? '#c8d6f0' : '#ffb020';
    glow = hp >= 3 ? 'rgba(200, 214, 240, 0.45)' : 'rgba(255, 176, 32, 0.52)';
  } else if (kind === 'explosive') {
    hp = 1;
    points = 220;
    color = COLORS.coral;
    glow = 'rgba(255, 59, 127, 0.72)';
  } else if (kind === 'prism') {
    hp = 2;
    points = 320;
    color = COLORS.violet;
    glow = 'rgba(155, 108, 255, 0.65)';
  } else if (kind === 'indestructible') {
    hp = 9999;
    points = 0;
    color = COLORS.indestructible;
    glow = 'rgba(120, 145, 195, 0.28)';
  }

  return {
    id: nextBrickId++,
    x,
    y,
    w,
    h: BRICK_HEIGHT,
    hp,
    maxHp: hp,
    kind,
    color,
    glow,
    flashTimer: 0,
    pulsePhase: (col * 0.45 + row * 0.7) % (Math.PI * 2),
    points,
    isBossDrone,
  };
}

/**
 * Generates varied arcade formations for non-boss stages.
 * Every stage divisible by 5 is handled by the Boss encounter system.
 */
export function generateStageBricks(stage: number): Brick[] {
  const bricks: Brick[] = [];
  const pattern = (stage - 1) % 6;
  const armorTier = Math.min(3, 1 + Math.floor((stage - 1) / 4));
  const extraRows = Math.min(2, Math.floor((stage - 1) / 6));
  const rows = 5 + extraRows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < BRICK_COLS; c++) {
      let place = false;
      let kind: BrickKind = 'standard';

      if (pattern === 0) {
        // Stage 1: Clean arcade wall with central explosive prisms
        place = true;
        if (r === 0 && c % 2 === 0) kind = 'armored';
        if (r === 2 && (c === 3 || c === 7)) kind = 'explosive';
        if (r === 1 && c === 5) kind = 'prism';
      } else if (pattern === 1) {
        // Twin Towers with skybridge
        place = c <= 3 || c >= BRICK_COLS - 4 || r === 1 || r === 2;
        if (r === 0 && (c === 1 || c === 9)) kind = 'prism';
        if (r === 2 && (c === 4 || c === 6)) kind = 'explosive';
        if (r === rows - 1 && (c === 2 || c === 8)) kind = 'armored';
      } else if (pattern === 2) {
        // Diamond Prism Fortress
        const centerDist = Math.abs(c - 5) + Math.abs(r - Math.floor(rows / 2));
        place = centerDist <= 5;
        if (centerDist === 1) kind = 'explosive';
        else if (centerDist === 2) kind = 'prism';
        else if (centerDist === 4 && r % 2 === 0) kind = 'armored';
      } else if (pattern === 3) {
        // Checkerboard Vault with steel bumpers on higher stages
        place = (r + c) % 2 === 0 || r === 0 || r === rows - 1;
        if (r === 0 && c % 3 === 1) kind = 'armored';
        if (r === Math.floor(rows / 2) && (c === 2 || c === 8)) kind = 'explosive';
        if (stage >= 4 && r === rows - 1 && (c === 3 || c === 7)) kind = 'indestructible';
      } else if (pattern === 4) {
        // Chevron Wave
        const wave = Math.abs(c - 5);
        place = r >= wave - 2 && r <= wave + 2;
        if (c === 5 && r === 2) kind = 'explosive';
        else if (r === 0 && c % 2 === 1) kind = 'prism';
        else if (wave === 3 && r % 2 === 0) kind = 'armored';
      } else {
        // Fortress Crosshair
        place = r === 1 || r === rows - 2 || c === 5 || (c >= 1 && c <= 9 && r % 2 === 0);
        if (r === 1 && (c === 1 || c === 9)) kind = 'indestructible';
        else if ((c === 3 || c === 7) && r === 2) kind = 'explosive';
        else if (c === 5 && r >= 1 && r <= 3) kind = 'prism';
        else if (r === rows - 2 && c % 2 === 0) kind = 'armored';
      }

      if (!place) continue;

      const hpOverride = kind === 'armored' ? Math.max(2, armorTier) : undefined;
      bricks.push(createBrick(c, r, kind, hpOverride));
    }
  }

  // Guarantee stage always contains at least one explosive or prism brick for juice
  if (bricks.length > 0 && !bricks.some((b) => b.kind === 'explosive')) {
    const mid = bricks[Math.floor(bricks.length / 2)];
    if (mid.kind !== 'indestructible') {
      mid.kind = 'explosive';
      mid.hp = 1;
      mid.maxHp = 1;
      mid.color = COLORS.coral;
      mid.glow = 'rgba(255, 59, 127, 0.72)';
      mid.points = 220;
    }
  }

  return bricks;
}
