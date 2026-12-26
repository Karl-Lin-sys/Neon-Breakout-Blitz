import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBrickScore,
  calculateComboMultiplier,
  circleRectCollision,
  clampPaddleX,
  createBossForStage,
  isBossStage,
  nextComboState,
  normalizeAndClampBallVelocity,
  reflectBallOffPaddle,
  selectBossAttackPattern,
  splitBalls,
} from './physics';
import { generateStageBricks } from './levels';
import {
  DEFAULT_LEADERBOARD,
  getBestScore,
  insertScore,
  isHighScore,
  loadLeaderboard,
  sanitizeInitials,
  saveLeaderboard,
  type StorageLike,
} from './leaderboard';
import { BALL_MIN_VERTICAL_RATIO, MAX_BALLS, PADDLE_BASE_WIDTH } from './constants';
import type { Ball } from './types';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

test('circleRectCollision detects top hit and miss accurately', () => {
  const hit = circleRectCollision(100, 95, 8, 80, 100, 40, 20);
  assert.equal(hit.hit, true);
  assert.equal(hit.ny, -1);
  assert.ok(hit.penetration > 0);

  const miss = circleRectCollision(50, 50, 8, 80, 100, 40, 20);
  assert.equal(miss.hit, false);
});

test('reflectBallOffPaddle angles left on left edge and right on right edge', () => {
  const paddle = { x: 400, w: PADDLE_BASE_WIDTH, vx: 0 };
  const centerHit = reflectBallOffPaddle({ x: 400, vx: 0, vy: 450, speed: 470 }, paddle);
  assert.ok(Math.abs(centerHit.vx) < 1);
  assert.ok(centerHit.vy < 0);

  const leftHit = reflectBallOffPaddle({ x: 400 - 55, vx: 0, vy: 450, speed: 470 }, paddle);
  assert.ok(leftHit.vx < -200);
  assert.ok(leftHit.vy < 0);

  const rightHit = reflectBallOffPaddle({ x: 400 + 55, vx: 0, vy: 450, speed: 470 }, paddle);
  assert.ok(rightHit.vx > 200);
  assert.ok(rightHit.vy < 0);
});

test('normalizeAndClampBallVelocity enforces minimum vertical ratio', () => {
  const v = normalizeAndClampBallVelocity(500, 2, 500);
  const mag = Math.hypot(v.vx, v.vy);
  assert.ok(Math.abs(mag - 500) < 0.01);
  assert.ok(Math.abs(v.vy) / mag >= BALL_MIN_VERTICAL_RATIO - 0.001);
});

test('combo multiplier and decay behave deterministically', () => {
  assert.equal(calculateComboMultiplier(1), 1);
  assert.equal(calculateComboMultiplier(3), 2);
  assert.equal(calculateComboMultiplier(20), 8);
  assert.equal(calculateBrickScore(100, 3), 200);

  const scored = nextComboState(2, 1.0, true, 0.016);
  assert.equal(scored.combo, 3);
  assert.ok(scored.comboTimer > 2.5);

  const expired = nextComboState(3, 0.01, false, 0.05);
  assert.equal(expired.combo, 0);
  assert.equal(expired.comboTimer, 0);
});

test('splitBalls triples active balls and caps at MAX_BALLS', () => {
  let id = 10;
  const start: Ball[] = [
    {
      id: 1,
      x: 400,
      y: 300,
      vx: 0,
      vy: -500,
      radius: 8,
      speed: 500,
      stuck: false,
      stuckOffsetX: 0,
      trail: [],
      flashTimer: 0,
    },
  ];

  const tripled = splitBalls(start, () => id++);
  assert.equal(tripled.length, 3);

  const many = Array.from({ length: 8 }, (_, idx) => ({ ...start[0], id: idx }));
  const capped = splitBalls(many, () => id++);
  assert.equal(capped.length, MAX_BALLS);
});

test('boss stages trigger every 5 stages with scaling HP and distinct patterns', () => {
  assert.equal(isBossStage(1), false);
  assert.equal(isBossStage(4), false);
  assert.equal(isBossStage(5), true);
  assert.equal(isBossStage(10), true);
  assert.equal(isBossStage(15), true);

  const b5 = createBossForStage(5);
  const b10 = createBossForStage(10);
  const b15 = createBossForStage(15);

  assert.equal(b5.archetype, 'sentinel');
  assert.equal(b10.archetype, 'hydra');
  assert.equal(b15.archetype, 'nexus');
  assert.ok(b10.maxHp > b5.maxHp);
  assert.ok(b15.maxHp > b10.maxHp);

  const p1 = selectBossAttackPattern({ ...b5, patternIndex: 0, phase: 1 });
  const p2 = selectBossAttackPattern({ ...b5, patternIndex: 1, phase: 1 });
  assert.notEqual(p1, p2);
});

test('generateStageBricks produces varied playable formations with explosive bricks', () => {
  const s1 = generateStageBricks(1);
  const s2 = generateStageBricks(2);
  const s4 = generateStageBricks(4);
  assert.ok(s1.length > 30);
  assert.ok(s2.length > 25);
  assert.ok(s1.some((b) => b.kind === 'explosive'));
  assert.ok(s4.some((b) => b.kind === 'indestructible'));
});

test('clampPaddleX keeps paddle inside arena walls', () => {
  assert.ok(clampPaddleX(-500, 128) >= 84);
  assert.ok(clampPaddleX(1500, 128) <= 816);
});

test('leaderboard seeds, sanitizes, sorts, caps at 10, and persists to storage', () => {
  const storage = createMemoryStorage();
  const initial = loadLeaderboard(storage);
  assert.equal(initial.length, DEFAULT_LEADERBOARD.length);
  assert.equal(getBestScore(initial), DEFAULT_LEADERBOARD[0].score);

  assert.equal(sanitizeInitials('a!b@c99'), 'ABC');
  assert.equal(sanitizeInitials('   '), 'ACE');
  assert.equal(isHighScore(99999, initial), true);

  let board = initial;
  for (let i = 0; i < 8; i++) {
    const res = insertScore(board, {
      initials: `p${i}`,
      score: 1000 * (i + 1),
      stage: i + 1,
      mode: 'classic',
      date: '2026-12-26',
    });
    board = res.entries;
  }
  saveLeaderboard(board, storage);

  const reloaded = loadLeaderboard(storage);
  assert.equal(reloaded.length, 10);
  assert.ok(reloaded[0].score >= reloaded[1].score);
  assert.ok(reloaded[8].score >= reloaded[9].score);
});
