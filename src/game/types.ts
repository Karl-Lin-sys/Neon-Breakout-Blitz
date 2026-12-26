export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';
export type GameMode = 'classic' | 'boss_rush';

export type BrickKind =
  | 'standard'
  | 'armored'
  | 'explosive'
  | 'prism'
  | 'indestructible';

export type PowerUpKind = 'multi' | 'laser' | 'wide' | 'shield' | 'life';

export interface Brick {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  kind: BrickKind;
  color: string;
  glow: string;
  flashTimer: number;
  pulsePhase: number;
  points: number;
  isBossDrone?: boolean;
}

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  speed: number;
  stuck: boolean;
  stuckOffsetX: number;
  trail: Array<{ x: number; y: number }>;
  isPiercing?: boolean;
  flashTimer: number;
}

export interface Paddle {
  x: number; // center x
  y: number; // top y
  w: number;
  baseW: number;
  h: number;
  vx: number;
  squashX: number;
  squashY: number;
  recoilY: number;
  hitFlash: number;
}

export interface LaserBolt {
  x: number;
  y: number;
  vy: number;
  w: number;
  h: number;
  damage: number;
  color: string;
}

export interface PowerUpDrop {
  id: number;
  x: number;
  y: number;
  vy: number;
  kind: PowerUpKind;
  w: number;
  h: number;
  phase: number;
}

export type BossArchetype = 'sentinel' | 'hydra' | 'nexus';
export type BossAttackKind = 'aimed_volley' | 'laser_sweep' | 'drone_summon' | 'spread_ring';

export interface BossProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  kind: 'orb' | 'shard';
}

export interface BossBeam {
  x: number; // center x of vertical beam
  w: number;
  state: 'telegraph' | 'active' | 'fade';
  timer: number;
  duration: number;
  color: string;
}

export interface BossEntity {
  archetype: BossArchetype;
  name: string;
  subtitle: string;
  x: number; // center x
  y: number; // center y
  w: number;
  h: number;
  vx: number;
  hp: number;
  maxHp: number;
  ghostHp: number;
  phase: 1 | 2;
  hitFlash: number;
  squashX: number;
  squashY: number;
  attackCooldown: number;
  attackState: 'idle' | 'telegraph' | 'firing';
  activeAttack: BossAttackKind | null;
  stateTimer: number;
  telegraphTargetX: number;
  patternIndex: number;
  wingAngle: number;
  dying: boolean;
  deathTimer: number;
  invulnTimer: number;
  shieldActive: boolean;
  shieldPhase: number;
}

export interface ActivePowerUpStatus {
  kind: 'laser' | 'wide' | 'shield';
  remaining: number;
  duration: number;
}

export interface HudSnapshot {
  screen: GameScreenState;
  mode: GameMode;
  score: number;
  bestScore: number;
  lives: number;
  maxLives: number;
  stage: number;
  combo: number;
  comboTimer: number; // 0..1
  muted: boolean;
  activePowerUps: ActivePowerUpStatus[];
  shieldCharges: number;
  ballStuck: boolean;
  boss: {
    name: string;
    hp: number;
    maxHp: number;
    ghostHp: number;
    phase: 1 | 2;
    attackLabel: string;
    isTelegraphing: boolean;
  } | null;
  stageBanner: string | null;
  runSummary: RunSummary | null;
}

export interface RunSummary {
  score: number;
  bestScore: number;
  stage: number;
  mode: GameMode;
  bricksBroken: number;
  bossesDefeated: number;
  maxCombo: number;
  isNewBest: boolean;
  qualifiesForBoard: boolean;
  savedToBoard: boolean;
  victory: boolean;
}

export interface LeaderboardEntry {
  id: string;
  initials: string;
  score: number;
  stage: number;
  mode: GameMode;
  date: string;
}
