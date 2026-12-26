export const ARENA_WIDTH = 900;
export const ARENA_HEIGHT = 680;

export const WALL_PADDING = 18;
export const PLAYFIELD_TOP = 64;
export const PLAYFIELD_BOTTOM = ARENA_HEIGHT;

export const PADDLE_Y = ARENA_HEIGHT - 44;
export const PADDLE_BASE_WIDTH = 128;
export const PADDLE_WIDE_MULTIPLIER = 1.45;
export const PADDLE_HEIGHT = 16;
export const PADDLE_KEYBOARD_SPEED = 760;

export const BALL_RADIUS = 8;
export const BALL_BASE_SPEED = 470;
export const BALL_MAX_SPEED = 760;
export const BALL_MIN_VERTICAL_RATIO = 0.28; // prevents endless horizontal loops
export const MAX_BALLS = 12;

export const BRICK_COLS = 11;
export const BRICK_GAP = 6;
export const BRICK_HEIGHT = 24;
export const BRICK_TOP_OFFSET = 104;
export const BRICK_SIDE_MARGIN = 34;

export const MAX_LIVES = 5;
export const STARTING_LIVES = 3;

export const POWERUP_FALL_SPEED = 165;
export const POWERUP_DROP_CHANCE = 0.21;
export const LASER_DURATION = 12;
export const WIDE_DURATION = 14;
export const LASER_FIRE_COOLDOWN = 0.19;
export const LASER_BOLT_SPEED = 860;

export const COMBO_DECAY_SECONDS = 3.2;

export const COLORS = {
  bg: '#05070e',
  grid: 'rgba(56, 118, 200, 0.11)',
  frame: '#1a2846',
  frameGlow: '#22e5ff',
  cyan: '#22e5ff',
  coral: '#ff3b7f',
  amber: '#ffb020',
  lime: '#5eff78',
  violet: '#9b6cff',
  white: '#f4f9ff',
  mutedText: '#8ea2c7',
  indestructible: '#3c4a6b',
} as const;

export const BRICK_ROW_PALETTE = [
  { color: '#ff3b7f', glow: 'rgba(255, 59, 127, 0.55)' },
  { color: '#ff7a2f', glow: 'rgba(255, 122, 47, 0.5)' },
  { color: '#ffb020', glow: 'rgba(255, 176, 32, 0.5)' },
  { color: '#5eff78', glow: 'rgba(94, 255, 120, 0.48)' },
  { color: '#22e5ff', glow: 'rgba(34, 229, 255, 0.52)' },
  { color: '#9b6cff', glow: 'rgba(155, 108, 255, 0.52)' },
] as const;

export const POWERUP_META: Record<
  'multi' | 'laser' | 'wide' | 'shield' | 'life',
  { label: string; short: string; color: string; bg: string }
> = {
  multi: { label: 'MULTI', short: '×3', color: '#5eff78', bg: '#0c2614' },
  laser: { label: 'LASER', short: 'LZ', color: '#22e5ff', bg: '#07222d' },
  wide: { label: 'WIDE', short: 'WD', color: '#ffb020', bg: '#2b1c05' },
  shield: { label: 'SHIELD', short: 'SH', color: '#9b6cff', bg: '#1b1133' },
  life: { label: 'CORE', short: '+1', color: '#ff3b7f', bg: '#2e0b1a' },
};
