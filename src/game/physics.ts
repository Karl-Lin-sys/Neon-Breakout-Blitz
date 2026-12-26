import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BALL_BASE_SPEED,
  BALL_MAX_SPEED,
  BALL_MIN_VERTICAL_RATIO,
  COMBO_DECAY_SECONDS,
  MAX_BALLS,
  PLAYFIELD_TOP,
  WALL_PADDING,
} from './constants';
import type { Ball, BossArchetype, BossAttackKind, BossEntity, Paddle } from './types';

export interface CircleRectHit {
  hit: boolean;
  nx: number;
  ny: number;
  penetration: number;
}

/**
 * Pure circle vs axis-aligned rectangle collision test with minimum translation normal.
 */
export function circleRectCollision(
  cx: number,
  cy: number,
  radius: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): CircleRectHit {
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));

  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq > radius * radius) {
    return { hit: false, nx: 0, ny: 0, penetration: 0 };
  }

  if (distSq === 0) {
    // Ball center is inside the rectangle — push out along shallowest axis
    const leftPen = cx - rx;
    const rightPen = rx + rw - cx;
    const topPen = cy - ry;
    const bottomPen = ry + rh - cy;
    const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
    if (minPen === leftPen) return { hit: true, nx: -1, ny: 0, penetration: radius + leftPen };
    if (minPen === rightPen) return { hit: true, nx: 1, ny: 0, penetration: radius + rightPen };
    if (minPen === topPen) return { hit: true, nx: 0, ny: -1, penetration: radius + topPen };
    return { hit: true, nx: 0, ny: 1, penetration: radius + bottomPen };
  }

  const dist = Math.sqrt(distSq);
  return {
    hit: true,
    nx: dx / dist,
    ny: dy / dist,
    penetration: radius - dist,
  };
}

/**
 * Clamps a ball velocity vector so it maintains its target speed and never gets
 * trapped bouncing nearly horizontally forever.
 */
export function normalizeAndClampBallVelocity(
  vx: number,
  vy: number,
  targetSpeed: number
): { vx: number; vy: number } {
  let len = Math.hypot(vx, vy);
  if (len < 1e-5) {
    return { vx: 0, vy: -targetSpeed };
  }
  let nx = vx / len;
  let ny = vy / len;

  if (Math.abs(ny) < BALL_MIN_VERTICAL_RATIO) {
    const signY = ny < 0 ? -1 : ny > 0 ? 1 : -1;
    const signX = nx < 0 ? -1 : 1;
    ny = signY * BALL_MIN_VERTICAL_RATIO;
    nx = signX * Math.sqrt(1 - ny * ny);
  }

  return {
    vx: nx * targetSpeed,
    vy: ny * targetSpeed,
  };
}

/**
 * Responsive arcade paddle deflection:
 * - Impact offset (-1..+1) maps up to ~64° deflection angle
 * - Paddle velocity imparts subtle spin/English for skilled shot shaping
 * - Slightly escalates speed up to BALL_MAX_SPEED for rally intensity
 */
export function reflectBallOffPaddle(
  ball: Pick<Ball, 'x' | 'vx' | 'vy' | 'speed'>,
  paddle: Pick<Paddle, 'x' | 'w' | 'vx'>,
  speedBoost = 4
): { vx: number; vy: number; speed: number; offset: number } {
  const halfW = paddle.w / 2;
  const rawOffset = (ball.x - paddle.x) / halfW;
  const offset = Math.max(-1, Math.min(1, rawOffset));

  // Max bounce angle from vertical = 64 degrees (~1.117 rad)
  const maxAngle = (64 * Math.PI) / 180;
  const paddleInfluence = Math.max(-0.22, Math.min(0.22, paddle.vx / 1800));
  const angle = Math.max(-maxAngle, Math.min(maxAngle, offset * maxAngle + paddleInfluence));

  const nextSpeed = Math.min(BALL_MAX_SPEED, Math.max(BALL_BASE_SPEED, ball.speed + speedBoost));
  const vx = Math.sin(angle) * nextSpeed;
  const vy = -Math.abs(Math.cos(angle) * nextSpeed);
  const clamped = normalizeAndClampBallVelocity(vx, vy, nextSpeed);

  return {
    vx: clamped.vx,
    vy: clamped.vy,
    speed: nextSpeed,
    offset,
  };
}

/**
 * Reflects a velocity vector across a unit normal.
 */
export function reflectVector(
  vx: number,
  vy: number,
  nx: number,
  ny: number
): { vx: number; vy: number } {
  const dot = vx * nx + vy * ny;
  return {
    vx: vx - 2 * dot * nx,
    vy: vy - 2 * dot * ny,
  };
}

/**
 * Computes brick score scaled by active combo multiplier (capped at 8x).
 */
export function calculateComboMultiplier(combo: number): number {
  if (combo <= 1) return 1;
  return Math.min(8, 1 + Math.floor((combo - 1) / 2));
}

export function calculateBrickScore(basePoints: number, combo: number): number {
  return Math.round(basePoints * calculateComboMultiplier(combo));
}

export function nextComboState(
  currentCombo: number,
  currentTimer: number,
  didScore: boolean,
  dt: number
): { combo: number; comboTimer: number } {
  if (didScore) {
    return {
      combo: currentCombo + 1,
      comboTimer: COMBO_DECAY_SECONDS,
    };
  }
  const nextTimer = Math.max(0, currentTimer - dt);
  return {
    combo: nextTimer > 0 ? currentCombo : 0,
    comboTimer: nextTimer,
  };
}

/**
 * Splits active balls into angled triplets up to MAX_BALLS.
 */
export function splitBalls(balls: Ball[], createId: () => number): Ball[] {
  const result = balls.map((b) => ({ ...b, trail: [...b.trail] }));
  const snapshot = balls.filter((b) => !b.stuck);
  if (snapshot.length === 0) return result;

  const spreadAngles = [-0.42, 0.42];
  for (const src of snapshot) {
    const baseAngle = Math.atan2(src.vy, src.vx);
    for (const delta of spreadAngles) {
      if (result.length >= MAX_BALLS) return result;
      const a = baseAngle + delta;
      const clamped = normalizeAndClampBallVelocity(
        Math.cos(a) * src.speed,
        Math.sin(a) * src.speed,
        src.speed
      );
      result.push({
        id: createId(),
        x: src.x,
        y: src.y,
        vx: clamped.vx,
        vy: clamped.vy,
        radius: src.radius,
        speed: src.speed,
        stuck: false,
        stuckOffsetX: 0,
        trail: [],
        flashTimer: 0.14,
      });
    }
  }
  return result;
}

/**
 * Returns true on every 5th stage (5, 10, 15, ...).
 */
export function isBossStage(stage: number): boolean {
  return stage >= 5 && stage % 5 === 0;
}

export function getBossArchetype(stage: number): BossArchetype {
  const tier = Math.floor(Math.max(5, stage) / 5);
  if (tier % 3 === 1) return 'sentinel';
  if (tier % 3 === 2) return 'hydra';
  return 'nexus';
}

export function createBossForStage(stage: number): BossEntity {
  const tier = Math.max(1, Math.floor(stage / 5));
  const archetype = getBossArchetype(stage);

  const meta: Record<
    BossArchetype,
    { name: string; subtitle: string; baseHp: number; w: number; h: number; vx: number }
  > = {
    sentinel: {
      name: 'AEGIS SENTINEL',
      subtitle: `Stage ${stage} Core`,
      baseHp: 26,
      w: 164,
      h: 64,
      vx: 165,
    },
    hydra: {
      name: 'PRISM HYDRA',
      subtitle: `Stage ${stage} Tri-Core`,
      baseHp: 38,
      w: 192,
      h: 68,
      vx: 195,
    },
    nexus: {
      name: 'OVERLORD NEXUS',
      subtitle: `Stage ${stage} Singularity`,
      baseHp: 50,
      w: 204,
      h: 72,
      vx: 225,
    },
  };

  const cfg = meta[archetype];
  const scaledHp = Math.round(cfg.baseHp + (tier - 1) * 14);

  return {
    archetype,
    name: cfg.name,
    subtitle: cfg.subtitle,
    x: ARENA_WIDTH / 2,
    y: PLAYFIELD_TOP + 116,
    w: cfg.w,
    h: cfg.h,
    vx: cfg.vx + Math.min(80, (tier - 1) * 20),
    hp: scaledHp,
    maxHp: scaledHp,
    ghostHp: scaledHp,
    phase: 1,
    hitFlash: 0,
    squashX: 1,
    squashY: 1,
    attackCooldown: 1.8,
    attackState: 'idle',
    activeAttack: null,
    stateTimer: 0,
    telegraphTargetX: ARENA_WIDTH / 2,
    patternIndex: 0,
    wingAngle: 0,
    dying: false,
    deathTimer: 0,
    invulnTimer: 0,
    shieldActive: false,
    shieldPhase: 0,
  };
}

/**
 * Deterministic boss attack pattern rotation tailored per archetype and phase.
 */
export function selectBossAttackPattern(boss: Pick<BossEntity, 'archetype' | 'patternIndex' | 'phase'>): BossAttackKind {
  const sequences: Record<BossArchetype, BossAttackKind[]> = {
    sentinel:
      boss.phase === 1
        ? ['aimed_volley', 'drone_summon', 'laser_sweep']
        : ['laser_sweep', 'aimed_volley', 'spread_ring', 'drone_summon'],
    hydra:
      boss.phase === 1
        ? ['spread_ring', 'drone_summon', 'aimed_volley']
        : ['spread_ring', 'laser_sweep', 'drone_summon', 'aimed_volley'],
    nexus:
      boss.phase === 1
        ? ['laser_sweep', 'spread_ring', 'aimed_volley', 'drone_summon']
        : ['spread_ring', 'laser_sweep', 'laser_sweep', 'drone_summon'],
  };
  const seq = sequences[boss.archetype];
  return seq[boss.patternIndex % seq.length];
}

export function getBossAttackLabel(attack: BossAttackKind | null): string {
  switch (attack) {
    case 'aimed_volley':
      return 'PULSE VOLLEY';
    case 'laser_sweep':
      return 'BEAM SWEEP';
    case 'drone_summon':
      return 'DRONE MATRIX';
    case 'spread_ring':
      return 'PRISM SPREAD';
    default:
      return '';
  }
}

export function clampPaddleX(x: number, width: number): number {
  const minX = WALL_PADDING + width / 2 + 2;
  const maxX = ARENA_WIDTH - WALL_PADDING - width / 2 - 2;
  return Math.max(minX, Math.min(maxX, x));
}

export function getBallStageSpeed(stage: number): number {
  return Math.min(BALL_MAX_SPEED - 110, BALL_BASE_SPEED + (stage - 1) * 18);
}

export function isBallOutOfBounds(y: number, radius: number): boolean {
  return y - radius > ARENA_HEIGHT + 16;
}
