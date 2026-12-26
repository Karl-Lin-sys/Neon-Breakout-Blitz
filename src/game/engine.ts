import { arcadeAudio } from './audio';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BALL_RADIUS,
  COLORS,
  LASER_BOLT_SPEED,
  LASER_DURATION,
  LASER_FIRE_COOLDOWN,
  MAX_LIVES,
  PADDLE_BASE_WIDTH,
  PADDLE_HEIGHT,
  PADDLE_KEYBOARD_SPEED,
  PADDLE_WIDE_MULTIPLIER,
  PADDLE_Y,
  PLAYFIELD_TOP,
  POWERUP_DROP_CHANCE,
  POWERUP_FALL_SPEED,
  POWERUP_META,
  STARTING_LIVES,
  WALL_PADDING,
  WIDE_DURATION,
} from './constants';
import {
  getBestScore,
  insertScore,
  isHighScore,
  loadLeaderboard,
  saveLeaderboard,
} from './leaderboard';
import { createBrick, generateStageBricks } from './levels';
import { EffectsPool } from './particles';
import {
  calculateBrickScore,
  circleRectCollision,
  clampPaddleX,
  createBossForStage,
  getBossAttackLabel,
  getBallStageSpeed,
  isBallOutOfBounds,
  isBossStage,
  nextComboState,
  normalizeAndClampBallVelocity,
  reflectBallOffPaddle,
  reflectVector,
  selectBossAttackPattern,
  splitBalls,
} from './physics';
import type {
  ActivePowerUpStatus,
  Ball,
  BossBeam,
  BossEntity,
  BossProjectile,
  Brick,
  GameMode,
  GameScreenState,
  HudSnapshot,
  LaserBolt,
  LeaderboardEntry,
  Paddle,
  PowerUpDrop,
  PowerUpKind,
  RunSummary,
} from './types';

interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onLeaderboardUpdate: (entries: LeaderboardEntry[]) => void;
}

export class PrismBreakerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private host: HTMLElement;
  private callbacks: EngineCallbacks;
  private resizeObserver: ResizeObserver | null = null;
  private rafId = 0;
  private lastTimestamp = 0;
  private running = false;

  // Viewport transform from logical ARENA coordinates to canvas CSS pixels
  private viewScale = 1;
  private viewOffsetX = 0;
  private viewOffsetY = 0;
  private cssWidth = ARENA_WIDTH;
  private cssHeight = ARENA_HEIGHT;
  private bgCanvas: HTMLCanvasElement | null = null;
  private pausedRendered = false;

  // State machine
  private screen: GameScreenState = 'title';
  private mode: GameMode = 'classic';
  private leaderboard: LeaderboardEntry[] = [];
  private bestScore = 0;

  // Gameplay counters
  private score = 0;
  private lives = STARTING_LIVES;
  private stage = 1;
  private combo = 0;
  private comboTimer = 0;
  private maxCombo = 0;
  private bricksBroken = 0;
  private bossesDefeated = 0;
  private stageBanner: string | null = null;
  private stageBannerTimer = 0;
  private stageClearDelay = 0;
  private pendingGameOverTimer = 0;
  private pendingVictory = false;
  private runSummary: RunSummary | null = null;
  private invulnFlashTimer = 0;
  private elapsedTime = 0;

  // Feel & feedback
  private trauma = 0;
  private shakeOffsetX = 0;
  private shakeOffsetY = 0;
  private shakeRot = 0;
  private hitstopTimer = 0;
  private screenFlashAlpha = 0;
  private screenFlashColor = '#ffffff';
  private pool = new EffectsPool();

  // Entities
  private paddle: Paddle;
  private balls: Ball[] = [];
  private bricks: Brick[] = [];
  private lasers: LaserBolt[] = [];
  private drops: PowerUpDrop[] = [];
  private boss: BossEntity | null = null;
  private bossProjectiles: BossProjectile[] = [];
  private bossBeams: BossBeam[] = [];

  // Power-up timers
  private laserTimer = 0;
  private laserCooldown = 0;
  private wideTimer = 0;
  private shieldCharges = 0;
  private shieldFlash = 0;

  // ID generators
  private nextBallId = 1;
  private nextDropId = 1;

  // Input state
  private keys = new Set<string>();
  private pointerActive = false;
  private pointerArenaX = ARENA_WIDTH / 2;
  private pointerDown = false;
  private touchActive = false;

  // HUD throttle
  private hudEmitAccum = 0;
  private lastHudKey = '';

  constructor(host: HTMLElement, canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.host = host;
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Could not acquire 2D rendering context');
    }
    this.ctx = context;
    this.callbacks = callbacks;

    this.leaderboard = loadLeaderboard();
    this.bestScore = getBestScore(this.leaderboard);
    this.callbacks.onLeaderboardUpdate(this.leaderboard);

    this.paddle = {
      x: ARENA_WIDTH / 2,
      y: PADDLE_Y,
      w: PADDLE_BASE_WIDTH,
      baseW: PADDLE_BASE_WIDTH,
      h: PADDLE_HEIGHT,
      vx: 0,
      squashX: 1,
      squashY: 1,
      recoilY: 0,
      hitFlash: 0,
    };

    this.setupAttractMode();
    this.bindEvents();
    this.handleResize();
    this.syncBodyState();
    this.emitHud(true);
    this.startLoop();
  }

  public destroy(): void {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    this.unbindEvents();
  }

  public getLeaderboard(): LeaderboardEntry[] {
    return this.leaderboard;
  }

  public startGame(mode: GameMode = 'classic'): void {
    this.mode = mode;
    this.screen = 'playing';
    this.pausedRendered = false;
    this.score = 0;
    this.lives = STARTING_LIVES;
    this.stage = mode === 'boss_rush' ? 5 : 1;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.bricksBroken = 0;
    this.bossesDefeated = 0;
    this.runSummary = null;
    this.pendingGameOverTimer = 0;
    this.pendingVictory = false;
    this.stageClearDelay = 0;
    this.trauma = 0;
    this.hitstopTimer = 0;
    this.screenFlashAlpha = 0;
    this.invulnFlashTimer = 0;
    this.keys.clear();
    this.pointerDown = false;
    this.pool.clear();

    this.clearPowerUps();
    this.loadStage(this.stage);
    this.syncBodyState();
    this.emitHud(true);
    this.render();
    if (!this.running) this.startLoop();
  }

  public togglePause(): void {
    if (this.screen === 'playing') {
      this.screen = 'paused';
      this.pausedRendered = true;
      this.keys.clear();
      this.pointerDown = false;
      this.render();
      this.running = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      this.syncBodyState();
      this.emitHud(true);
    } else if (this.screen === 'paused') {
      this.screen = 'playing';
      this.pausedRendered = false;
      this.lastTimestamp = performance.now();
      this.syncBodyState();
      this.emitHud(true);
      this.startLoop();
    }
  }

  public restart(): void {
    this.startGame(this.mode);
  }

  public returnToTitle(): void {
    this.screen = 'title';
    this.keys.clear();
    this.pointerDown = false;
    this.runSummary = null;
    this.setupAttractMode();
    this.syncBodyState();
    this.emitHud(true);
    if (!this.running) this.startLoop();
  }

  public toggleMute(): void {
    arcadeAudio.unlock();
    arcadeAudio.toggleMute();
    this.emitHud(true);
  }

  public saveScoreToLeaderboard(initials: string): LeaderboardEntry[] {
    if (!this.runSummary || this.runSummary.savedToBoard) {
      return this.leaderboard;
    }
    const { entries } = insertScore(this.leaderboard, {
      initials,
      score: this.runSummary.score,
      stage: this.runSummary.stage,
      mode: this.runSummary.mode,
    });
    this.leaderboard = entries;
    saveLeaderboard(this.leaderboard);
    this.bestScore = getBestScore(this.leaderboard);
    this.runSummary = { ...this.runSummary, savedToBoard: true, bestScore: this.bestScore };
    this.callbacks.onLeaderboardUpdate(this.leaderboard);
    this.emitHud(true);
    return this.leaderboard;
  }

  private syncBodyState(): void {
    if (typeof document !== 'undefined') {
      document.body.dataset.state = this.screen;
    }
  }

  private clearPowerUps(): void {
    this.laserTimer = 0;
    this.laserCooldown = 0;
    this.wideTimer = 0;
    this.shieldCharges = 0;
    this.shieldFlash = 0;
    this.paddle.w = PADDLE_BASE_WIDTH;
  }

  private setupAttractMode(): void {
    this.pool.clear();
    this.lasers = [];
    this.drops = [];
    this.boss = null;
    this.bossProjectiles = [];
    this.bossBeams = [];
    this.clearPowerUps();
    this.stage = 3;
    this.bricks = generateStageBricks(3);
    this.paddle.x = ARENA_WIDTH / 2;
    this.paddle.w = PADDLE_BASE_WIDTH + 18;
    this.paddle.vx = 0;
    this.balls = [
      {
        id: this.nextBallId++,
        x: ARENA_WIDTH / 2 - 40,
        y: PADDLE_Y - 110,
        vx: 270,
        vy: -395,
        radius: BALL_RADIUS,
        speed: 480,
        stuck: false,
        stuckOffsetX: 0,
        trail: [],
        flashTimer: 0,
      },
      {
        id: this.nextBallId++,
        x: ARENA_WIDTH / 2 + 60,
        y: PADDLE_Y - 160,
        vx: -235,
        vy: -415,
        radius: BALL_RADIUS,
        speed: 480,
        stuck: false,
        stuckOffsetX: 0,
        trail: [],
        flashTimer: 0,
      },
    ];
  }

  private loadStage(stage: number): void {
    this.lasers = [];
    this.drops = [];
    this.bossProjectiles = [];
    this.bossBeams = [];
    this.stageClearDelay = 0;
    this.paddle.x = ARENA_WIDTH / 2;
    this.paddle.vx = 0;
    this.paddle.recoilY = 0;

    if (isBossStage(stage)) {
      this.boss = createBossForStage(stage);
      this.bricks = this.createBossEscortBricks(stage);
      this.stageBanner = `${this.boss.name}`;
      this.stageBannerTimer = 2.4;
      arcadeAudio.playBossTelegraph();
      this.addTrauma(0.32);
    } else {
      this.boss = null;
      this.bricks = generateStageBricks(stage);
      this.stageBanner = `STAGE ${stage}`;
      this.stageBannerTimer = 1.65;
    }

    this.spawnStuckBall();
  }

  private createBossEscortBricks(stage: number): Brick[] {
    const out: Brick[] = [];
    const tier = Math.floor(stage / 5);
    const cols = tier === 1 ? [1, 2, 8, 9] : [0, 1, 2, 8, 9, 10];
    for (const c of cols) {
      out.push(
        createBrick(c, 5, c % 2 === 0 ? 'armored' : 'standard', c % 2 === 0 ? 2 : 1, {
          color: '#9b6cff',
          glow: 'rgba(155, 108, 255, 0.55)',
        }, true)
      );
    }
    return out;
  }

  private spawnStuckBall(): void {
    const speed = getBallStageSpeed(this.stage);
    this.balls = [
      {
        id: this.nextBallId++,
        x: this.paddle.x,
        y: this.paddle.y - BALL_RADIUS - 2,
        vx: 0,
        vy: -speed,
        radius: BALL_RADIUS,
        speed,
        stuck: true,
        stuckOffsetX: 0,
        trail: [],
        flashTimer: 0,
      },
    ];
  }

  private launchStuckBalls(): boolean {
    let launched = false;
    for (const b of this.balls) {
      if (!b.stuck) continue;
      b.stuck = false;
      const offsetBias = (b.stuckOffsetX / (this.paddle.w * 0.5)) * 0.65;
      const paddleBias = Math.max(-0.35, Math.min(0.35, this.paddle.vx / 1400));
      const angle = offsetBias + paddleBias + (Math.random() - 0.5) * 0.14;
      const clamped = normalizeAndClampBallVelocity(
        Math.sin(angle) * b.speed,
        -Math.cos(angle) * b.speed,
        b.speed
      );
      b.vx = clamped.vx;
      b.vy = clamped.vy;
      this.paddle.squashX = 1.18;
      this.paddle.squashY = 0.8;
      this.pool.directionalSparks(b.x, b.y, 0, -1, COLORS.cyan, 8);
      launched = true;
    }
    if (launched) arcadeAudio.playPaddleHit(0.7);
    return launched;
  }

  private addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  private triggerScreenFlash(color: string, alpha = 0.22): void {
    this.screenFlashColor = color;
    this.screenFlashAlpha = Math.max(this.screenFlashAlpha, alpha);
  }

  private addScore(points: number, x?: number, y?: number, color: string = COLORS.white, scale = 1): void {
    this.score += points;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
    }
    if (x !== undefined && y !== undefined) {
      this.pool.floatText(x, y, `+${Math.round(points)}`, color, scale);
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.host);
  }

  private unbindEvents(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
  }

  private handleResize(): void {
    const rect = this.host.getBoundingClientRect();
    const width = Math.max(300, Math.round(rect.width));
    const height = Math.max(300, Math.round(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    this.cssWidth = width;
    this.cssHeight = height;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Fit logical arena cleanly inside viewport with small safe breathing room
    const padX = width < 640 ? 6 : 24;
    const padY = width < 640 ? 84 : 22;
    const scaleX = (width - padX * 2) / ARENA_WIDTH;
    const scaleY = (height - padY * 2) / ARENA_HEIGHT;
    this.viewScale = Math.max(0.32, Math.min(scaleX, scaleY));
    this.viewOffsetX = (width - ARENA_WIDTH * this.viewScale) / 2;
    this.viewOffsetY =
      width < 640
        ? Math.max(88, (height - ARENA_HEIGHT * this.viewScale) / 2 + 24)
        : (height - ARENA_HEIGHT * this.viewScale) / 2;

    this.pausedRendered = false;
    this.bakeBackdrop(width, height);
    if (this.screen === 'paused') {
      this.render();
      this.pausedRendered = true;
    }
  }

  private bakeBackdrop(width: number, height: number): void {
    const off = document.createElement('canvas');
    off.width = width;
    off.height = height;
    const g = off.getContext('2d');
    if (!g) return;

    const bgGrad = g.createRadialGradient(
      width * 0.5,
      height * 0.32,
      40,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.75
    );
    bgGrad.addColorStop(0, '#0d152b');
    bgGrad.addColorStop(0.55, '#070a15');
    bgGrad.addColorStop(1, '#04060b');
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, width, height);

    g.strokeStyle = 'rgba(34, 229, 255, 0.04)';
    g.lineWidth = 1;
    const gStep = 44;
    g.beginPath();
    for (let x = 0; x < width; x += gStep) {
      g.moveTo(x, 0);
      g.lineTo(x, height);
    }
    for (let y = 0; y < height; y += gStep) {
      g.moveTo(0, y);
      g.lineTo(width, y);
    }
    g.stroke();

    this.bgCanvas = off;
  }

  private screenToArenaX(clientX: number): number {
    const rect = this.canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    return (localX - this.viewOffsetX) / this.viewScale;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
      return;
    }

    const code = e.code;
    if (['ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (code === 'KeyM' && !e.repeat) {
      this.toggleMute();
      return;
    }

    if (code === 'KeyR' && !e.repeat && (this.screen === 'playing' || this.screen === 'paused')) {
      this.restart();
      return;
    }

    if ((code === 'KeyP' || code === 'Escape') && !e.repeat) {
      if (this.screen === 'playing' || this.screen === 'paused') {
        this.togglePause();
      }
      return;
    }

    if (this.screen === 'title' && (code === 'Enter' || code === 'Space') && !e.repeat) {
      this.startGame('classic');
      return;
    }

    this.keys.add(code);
    if (
      this.screen === 'playing' &&
      (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') &&
      !e.repeat
    ) {
      arcadeAudio.unlock();
      const launched = this.launchStuckBalls();
      if (!launched && this.laserTimer > 0 && this.laserCooldown <= 0) {
        this.fireLasers();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.pointerDown = false;
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.keys.clear();
      this.pointerDown = false;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.screen !== 'playing') return;
    if (e.pointerType === 'touch') {
      this.touchActive = true;
    }
    this.pointerActive = true;
    this.pointerArenaX = this.screenToArenaX(e.clientX);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.screen !== 'playing') return;
    arcadeAudio.unlock();
    this.pointerDown = true;
    this.pointerActive = true;
    this.pointerArenaX = this.screenToArenaX(e.clientX);
    if (e.pointerType === 'touch') {
      this.touchActive = true;
    }
    const launched = this.launchStuckBalls();
    if (!launched && this.laserTimer > 0 && this.laserCooldown <= 0) {
      this.fireLasers();
    }
  };

  private handlePointerUp = (): void => {
    this.pointerDown = false;
    this.touchActive = false;
  };

  private startLoop(): void {
    this.running = true;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      this.update(dt);
      if (this.screen === 'paused') {
        if (!this.pausedRendered) {
          this.render();
          this.pausedRendered = true;
        }
      } else {
        this.render();
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    this.elapsedTime += dt;

    // Trauma shake & flash always tick in real dt even during hitstop
    this.trauma = Math.max(0, this.trauma - dt * 2.15);
    const shake = this.trauma * this.trauma;
    this.shakeOffsetX = (Math.random() * 2 - 1) * 16 * shake;
    this.shakeOffsetY = (Math.random() * 2 - 1) * 14 * shake;
    this.shakeRot = (Math.random() * 2 - 1) * 0.012 * shake;
    this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 2.6);
    this.invulnFlashTimer = Math.max(0, this.invulnFlashTimer - dt);

    if (this.stageBannerTimer > 0) {
      this.stageBannerTimer -= dt;
      if (this.stageBannerTimer <= 0) {
        this.stageBanner = null;
      }
    }

    if (this.screen === 'paused') {
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.pool.update(dt * 0.25);
      return;
    }

    if (this.screen === 'title') {
      this.updateAttractMode(dt);
      this.pool.update(dt);
      return;
    }

    if (this.screen === 'gameover') {
      this.pool.update(dt);
      return;
    }

    // Pending defeat/victory beat before modal opens
    if (this.pendingGameOverTimer > 0) {
      this.pendingGameOverTimer -= dt;
      this.pool.update(dt);
      if (this.pendingGameOverTimer <= 0) {
        this.finalizeGameOver(this.pendingVictory);
      }
      return;
    }

    // Active gameplay update
    this.updatePaddle(dt);
    this.updatePowerUpTimers(dt);
    this.updateBalls(dt);
    this.updateLasers(dt);
    this.updateDrops(dt);
    this.updateBricks(dt);
    this.updateBoss(dt);
    this.updateBossHazards(dt);
    this.pool.update(dt);

    const nextCombo = nextComboState(this.combo, this.comboTimer, false, dt);
    this.combo = nextCombo.combo;
    this.comboTimer = nextCombo.comboTimer;

    this.checkStageClear(dt);

    // Throttled HUD snapshot push
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.06) {
      this.hudEmitAccum = 0;
      this.emitHud(false);
    }
  }

  private updateAttractMode(dt: number): void {
    // Autonomous paddle gently chases lowest falling ball
    let targetX = ARENA_WIDTH / 2;
    let lowestY = -1;
    for (const b of this.balls) {
      if (b.vy > 0 && b.y > lowestY) {
        lowestY = b.y;
        targetX = b.x + Math.sin(this.elapsedTime * 1.3) * 26;
      }
    }
    const prevX = this.paddle.x;
    this.paddle.x = clampPaddleX(
      this.paddle.x + (targetX - this.paddle.x) * Math.min(1, dt * 8.5),
      this.paddle.w
    );
    this.paddle.vx = (this.paddle.x - prevX) / dt;
    this.decayPaddleJuice(dt);

    this.updateBalls(dt, true);
    this.updateBricks(dt);

    if (this.bricks.filter((b) => b.kind !== 'indestructible').length < 6) {
      this.bricks = generateStageBricks(((Math.floor(this.elapsedTime) % 5) + 1));
    }
    if (this.balls.length === 0) {
      this.setupAttractMode();
    }
  }

  private updatePaddle(dt: number): void {
    const prevX = this.paddle.x;
    const moveLeft = this.keys.has('ArrowLeft') || this.keys.has('KeyA');
    const moveRight = this.keys.has('ArrowRight') || this.keys.has('KeyD');
    const keyDir = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);

    if (keyDir !== 0) {
      this.pointerActive = false;
      this.paddle.x = clampPaddleX(
        this.paddle.x + keyDir * PADDLE_KEYBOARD_SPEED * dt,
        this.paddle.w
      );
    } else if (this.pointerActive || this.touchActive) {
      const clampedTarget = clampPaddleX(this.pointerArenaX, this.paddle.w);
      const lerp = this.touchActive ? 28 : 24;
      this.paddle.x += (clampedTarget - this.paddle.x) * Math.min(1, lerp * dt);
      this.paddle.x = clampPaddleX(this.paddle.x, this.paddle.w);
    }

    this.paddle.vx = (this.paddle.x - prevX) / dt;
    this.decayPaddleJuice(dt);

    // Hold Space/Click to keep firing lasers when armed
    if ((this.keys.has('Space') || this.pointerDown) && this.laserTimer > 0 && this.laserCooldown <= 0) {
      const hasStuck = this.balls.some((b) => b.stuck);
      if (!hasStuck) {
        this.fireLasers();
      }
    }
  }

  private decayPaddleJuice(dt: number): void {
    const s = Math.min(1, dt * 16);
    this.paddle.squashX += (1 - this.paddle.squashX) * s;
    this.paddle.squashY += (1 - this.paddle.squashY) * s;
    this.paddle.recoilY += (0 - this.paddle.recoilY) * s;
    this.paddle.hitFlash = Math.max(0, this.paddle.hitFlash - dt * 5);
  }

  private updatePowerUpTimers(dt: number): void {
    if (this.laserTimer > 0) {
      this.laserTimer = Math.max(0, this.laserTimer - dt);
    }
    if (this.laserCooldown > 0) {
      this.laserCooldown = Math.max(0, this.laserCooldown - dt);
    }
    if (this.wideTimer > 0) {
      this.wideTimer = Math.max(0, this.wideTimer - dt);
    }
    const targetW =
      this.wideTimer > 0 ? this.paddle.baseW * PADDLE_WIDE_MULTIPLIER : this.paddle.baseW;
    this.paddle.w += (targetW - this.paddle.w) * Math.min(1, dt * 11);
    this.paddle.x = clampPaddleX(this.paddle.x, this.paddle.w);
    this.shieldFlash = Math.max(0, this.shieldFlash - dt * 3);
  }

  private fireLasers(): void {
    this.laserCooldown = LASER_FIRE_COOLDOWN;
    const offsetX = this.paddle.w * 0.42;
    this.lasers.push(
      {
        x: this.paddle.x - offsetX,
        y: this.paddle.y - 6,
        vy: -LASER_BOLT_SPEED,
        w: 4,
        h: 18,
        damage: 1,
        color: COLORS.cyan,
      },
      {
        x: this.paddle.x + offsetX,
        y: this.paddle.y - 6,
        vy: -LASER_BOLT_SPEED,
        w: 4,
        h: 18,
        damage: 1,
        color: COLORS.cyan,
      }
    );
    this.paddle.recoilY = 4;
    arcadeAudio.playLaser();
    this.pool.directionalSparks(this.paddle.x - offsetX, this.paddle.y - 4, 0, -1, COLORS.cyan, 2);
    this.pool.directionalSparks(this.paddle.x + offsetX, this.paddle.y - 4, 0, -1, COLORS.cyan, 2);
  }

  private updateBalls(dt: number, attract = false): void {
    const surviving: Ball[] = [];

    for (const ball of this.balls) {
      ball.flashTimer = Math.max(0, ball.flashTimer - dt);

      if (ball.stuck) {
        ball.x = clampPaddleX(
          this.paddle.x + ball.stuckOffsetX,
          ball.radius * 2
        );
        ball.y = this.paddle.y - ball.radius - 2;
        ball.trail.length = 0;
        surviving.push(ball);
        continue;
      }

      // Record trail
      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > 10) {
        ball.trail.shift();
      }

      // Sub-step fast ball movement to prevent tunneling through thin bricks/paddle
      const subSteps = 2;
      const stepDt = dt / subSteps;
      let fellOut = false;

      for (let s = 0; s < subSteps; s++) {
        ball.x += ball.vx * stepDt;
        ball.y += ball.vy * stepDt;

        // Walls
        if (ball.x - ball.radius < WALL_PADDING) {
          ball.x = WALL_PADDING + ball.radius;
          ball.vx = Math.abs(ball.vx);
          if (!attract) arcadeAudio.playWallHit();
          this.pool.directionalSparks(WALL_PADDING, ball.y, 1, 0, COLORS.cyan, 4);
        } else if (ball.x + ball.radius > ARENA_WIDTH - WALL_PADDING) {
          ball.x = ARENA_WIDTH - WALL_PADDING - ball.radius;
          ball.vx = -Math.abs(ball.vx);
          if (!attract) arcadeAudio.playWallHit();
          this.pool.directionalSparks(ARENA_WIDTH - WALL_PADDING, ball.y, -1, 0, COLORS.cyan, 4);
        }

        if (ball.y - ball.radius < PLAYFIELD_TOP) {
          ball.y = PLAYFIELD_TOP + ball.radius;
          ball.vy = Math.abs(ball.vy);
          if (!attract) arcadeAudio.playWallHit();
          this.pool.directionalSparks(ball.x, PLAYFIELD_TOP, 0, 1, COLORS.cyan, 4);
        }

        // Floor shield barrier check
        const shieldY = ARENA_HEIGHT - 14;
        if (!attract && this.shieldCharges > 0 && ball.vy > 0 && ball.y + ball.radius >= shieldY) {
          ball.y = shieldY - ball.radius;
          const clamped = normalizeAndClampBallVelocity(ball.vx, -Math.abs(ball.vy), ball.speed);
          ball.vx = clamped.vx;
          ball.vy = clamped.vy;
          this.shieldCharges -= 1;
          this.shieldFlash = 1;
          this.addTrauma(0.24);
          arcadeAudio.playShieldSave();
          this.pool.shockwave(ball.x, shieldY, COLORS.violet, 95, 3);
          this.pool.burst(ball.x, shieldY, COLORS.violet, 16, 90, 260);
          continue;
        }

        // Paddle collision
        if (ball.vy > 0) {
          const hit = circleRectCollision(
            ball.x,
            ball.y,
            ball.radius,
            this.paddle.x - this.paddle.w / 2,
            this.paddle.y,
            this.paddle.w,
            this.paddle.h
          );
          if (hit.hit) {
            ball.y = this.paddle.y - ball.radius;
            const bounced = reflectBallOffPaddle(ball, this.paddle, attract ? 0 : 5);
            ball.vx = bounced.vx;
            ball.vy = bounced.vy;
            ball.speed = bounced.speed;
            ball.flashTimer = 0.08;

            this.paddle.squashX = 1.2;
            this.paddle.squashY = 0.78;
            this.paddle.recoilY = 5;
            this.paddle.hitFlash = 0.8;
            if (!attract) {
              arcadeAudio.playPaddleHit(Math.abs(bounced.offset));
              this.addTrauma(0.08);
            }
            this.pool.directionalSparks(ball.x, this.paddle.y, 0, -1, COLORS.cyan, 7);
          }
        }

        // Brick collisions
        for (let i = this.bricks.length - 1; i >= 0; i--) {
          const brick = this.bricks[i];
          const hit = circleRectCollision(
            ball.x,
            ball.y,
            ball.radius,
            brick.x,
            brick.y,
            brick.w,
            brick.h
          );
          if (!hit.hit) continue;

          ball.x += hit.nx * (hit.penetration + 0.5);
          ball.y += hit.ny * (hit.penetration + 0.5);
          const refl = reflectVector(ball.vx, ball.vy, hit.nx, hit.ny);
          const clamped = normalizeAndClampBallVelocity(refl.vx, refl.vy, ball.speed);
          ball.vx = clamped.vx;
          ball.vy = clamped.vy;
          ball.flashTimer = 0.07;

          this.damageBrick(brick, i, 1, hit.nx, hit.ny, attract);
          break; // 1 brick per sub-step prevents weird corner double bounces
        }

        // Boss collision
        if (!attract && this.boss && !this.boss.dying) {
          const bx = this.boss.x - this.boss.w / 2;
          const by = this.boss.y - this.boss.h / 2;
          const hit = circleRectCollision(ball.x, ball.y, ball.radius, bx, by, this.boss.w, this.boss.h);
          if (hit.hit) {
            ball.x += hit.nx * (hit.penetration + 1);
            ball.y += hit.ny * (hit.penetration + 1);
            const refl = reflectVector(ball.vx, ball.vy, hit.nx, hit.ny);
            const clamped = normalizeAndClampBallVelocity(refl.vx, refl.vy, ball.speed);
            ball.vx = clamped.vx;
            ball.vy = clamped.vy;
            ball.flashTimer = 0.1;
            this.damageBoss(1, ball.x, ball.y);
          }
        }

        if (isBallOutOfBounds(ball.y, ball.radius)) {
          if (attract) {
            ball.y = PLAYFIELD_TOP + 220;
            ball.vy = -Math.abs(ball.vy);
          } else {
            fellOut = true;
            break;
          }
        }
      }

      if (!fellOut) {
        surviving.push(ball);
      }
    }

    this.balls = surviving;

    if (!attract && this.balls.length === 0 && this.stageClearDelay <= 0) {
      this.handleLifeLost();
    }
  }

  private damageBrick(
    brick: Brick,
    index: number,
    damage: number,
    nx = 0,
    ny = -1,
    attract = false
  ): void {
    const cx = brick.x + brick.w / 2;
    const cy = brick.y + brick.h / 2;

    if (brick.kind === 'indestructible') {
      brick.flashTimer = 0.09;
      if (!attract) {
        arcadeAudio.playWallHit();
        this.addTrauma(0.05);
      }
      this.pool.directionalSparks(cx, cy, nx, ny, '#b8d0ff', 5);
      return;
    }

    brick.hp -= damage;
    brick.flashTimer = 0.09;

    if (brick.hp > 0) {
      if (!attract) {
        this.combo = nextComboState(this.combo, this.comboTimer, true, 0).combo;
        this.comboTimer = nextComboState(this.combo, this.comboTimer, true, 0).comboTimer;
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        arcadeAudio.playBrickHit(this.combo, false);
        this.addTrauma(0.09);
        this.addScore(40, cx, cy, brick.color, 0.85);
      }
      this.pool.directionalSparks(cx, cy, nx, ny, brick.color, 6);
      return;
    }

    // Destroyed!
    this.bricks.splice(index, 1);
    this.pool.burst(cx, cy, brick.color, 14, 70, 250, true);
    this.pool.shockwave(cx, cy, brick.color, brick.kind === 'explosive' ? 120 : 48, 2.5);

    if (!attract) {
      this.bricksBroken += 1;
      const cState = nextComboState(this.combo, this.comboTimer, true, 0);
      this.combo = cState.combo;
      this.comboTimer = cState.comboTimer;
      this.maxCombo = Math.max(this.maxCombo, this.combo);

      const pts = calculateBrickScore(brick.points, this.combo);
      const color = this.combo >= 6 ? COLORS.amber : brick.color;
      this.addScore(pts, cx, cy, color, this.combo >= 5 ? 1.15 : 1);

      if (brick.kind === 'explosive') {
        arcadeAudio.playExplosion();
        this.addTrauma(0.45);
        this.hitstopTimer = 0.045;
        this.triggerScreenFlash(COLORS.coral, 0.16);
        this.detonateNearbyBricks(cx, cy, 118);
      } else {
        arcadeAudio.playBrickHit(this.combo, true);
        this.addTrauma(brick.kind === 'prism' ? 0.22 : 0.13);
      }

      this.maybeSpawnPowerUp(cx, cy, brick.kind === 'prism');
    }
  }

  private detonateNearbyBricks(cx: number, cy: number, radius: number): void {
    const victims: Array<{ brick: Brick; dist: number }> = [];
    for (const b of this.bricks) {
      if (b.kind === 'indestructible') continue;
      const bx = b.x + b.w / 2;
      const by = b.y + b.h / 2;
      const dist = Math.hypot(bx - cx, by - cy);
      if (dist <= radius) {
        victims.push({ brick: b, dist });
      }
    }
    for (const v of victims) {
      const idx = this.bricks.indexOf(v.brick);
      if (idx !== -1) {
        this.damageBrick(v.brick, idx, 3, 0, -1, false);
      }
    }
  }

  private maybeSpawnPowerUp(x: number, y: number, guaranteed = false): void {
    if (!guaranteed && Math.random() > POWERUP_DROP_CHANCE) return;

    const roll = Math.random();
    let kind: PowerUpKind = 'multi';
    if (roll < 0.27) kind = 'multi';
    else if (roll < 0.54) kind = 'laser';
    else if (roll < 0.77) kind = 'wide';
    else if (roll < 0.93) kind = 'shield';
    else kind = this.lives < MAX_LIVES ? 'life' : 'multi';

    this.drops.push({
      id: this.nextDropId++,
      x,
      y,
      vy: POWERUP_FALL_SPEED,
      kind,
      w: 50,
      h: 22,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private applyPowerUp(kind: PowerUpKind, x: number, y: number): void {
    arcadeAudio.playPowerUp();
    const meta = POWERUP_META[kind];
    this.pool.shockwave(x, y, meta.color, 72, 3);
    this.pool.burst(x, y, meta.color, 14, 80, 220);

    if (kind === 'multi') {
      this.balls = splitBalls(this.balls, () => this.nextBallId++);
      this.pool.floatText(x, y - 18, 'MULTI-BALL!', meta.color, 1.18);
    } else if (kind === 'laser') {
      this.laserTimer = LASER_DURATION;
      this.pool.floatText(x, y - 18, 'LASERS ARMED', meta.color, 1.18);
    } else if (kind === 'wide') {
      this.wideTimer = WIDE_DURATION;
      this.pool.floatText(x, y - 18, 'WIDE PADDLE', meta.color, 1.15);
    } else if (kind === 'shield') {
      this.shieldCharges = Math.min(2, this.shieldCharges + 1);
      this.pool.floatText(x, y - 18, 'SHIELD ON', meta.color, 1.15);
    } else if (kind === 'life') {
      this.lives = Math.min(MAX_LIVES, this.lives + 1);
      this.pool.floatText(x, y - 18, '+1 CORE', meta.color, 1.2);
    }

    this.addScore(150);
    this.addTrauma(0.14);
    this.emitHud(true);
  }

  private updateLasers(dt: number): void {
    const alive: LaserBolt[] = [];
    for (const bolt of this.lasers) {
      bolt.y += bolt.vy * dt;
      if (bolt.y + bolt.h < PLAYFIELD_TOP) continue;

      let hitSomething = false;

      for (let i = this.bricks.length - 1; i >= 0; i--) {
        const b = this.bricks[i];
        if (
          bolt.x + bolt.w / 2 >= b.x &&
          bolt.x - bolt.w / 2 <= b.x + b.w &&
          bolt.y <= b.y + b.h &&
          bolt.y + bolt.h >= b.y
        ) {
          this.damageBrick(b, i, bolt.damage, 0, 1, false);
          hitSomething = true;
          break;
        }
      }

      if (!hitSomething && this.boss && !this.boss.dying) {
        const bx = this.boss.x - this.boss.w / 2;
        const by = this.boss.y - this.boss.h / 2;
        if (
          bolt.x >= bx &&
          bolt.x <= bx + this.boss.w &&
          bolt.y <= by + this.boss.h &&
          bolt.y + bolt.h >= by
        ) {
          this.damageBoss(0.65, bolt.x, bolt.y);
          hitSomething = true;
        }
      }

      if (!hitSomething) alive.push(bolt);
    }
    this.lasers = alive;
  }

  private updateDrops(dt: number): void {
    const alive: PowerUpDrop[] = [];
    for (const drop of this.drops) {
      drop.y += drop.vy * dt;
      drop.phase += dt * 6;
      if (drop.y > ARENA_HEIGHT + 30) continue;

      const hit =
        drop.x + drop.w / 2 >= this.paddle.x - this.paddle.w / 2 &&
        drop.x - drop.w / 2 <= this.paddle.x + this.paddle.w / 2 &&
        drop.y + drop.h / 2 >= this.paddle.y &&
        drop.y - drop.h / 2 <= this.paddle.y + this.paddle.h;

      if (hit) {
        this.applyPowerUp(drop.kind, drop.x, this.paddle.y);
      } else {
        alive.push(drop);
      }
    }
    this.drops = alive;
  }

  private updateBricks(dt: number): void {
    for (const b of this.bricks) {
      if (b.flashTimer > 0) b.flashTimer = Math.max(0, b.flashTimer - dt);
      b.pulsePhase += dt * 3.5;
    }
  }

  private damageBoss(dmg: number, hitX: number, hitY: number): void {
    const boss = this.boss;
    if (!boss || boss.dying || boss.invulnTimer > 0) return;

    const effectiveDmg = boss.shieldActive ? dmg * 0.45 : dmg;
    boss.hp = Math.max(0, boss.hp - effectiveDmg);
    boss.hitFlash = 0.095;
    boss.squashX = 1.1;
    boss.squashY = 0.88;
    arcadeAudio.playBossHit();
    this.addTrauma(0.18);
    this.pool.directionalSparks(hitX, hitY, 0, 1, COLORS.coral, 10);

    // Phase shift at 50% HP
    if (boss.phase === 1 && boss.hp > 0 && boss.hp <= boss.maxHp * 0.5) {
      boss.phase = 2;
      boss.invulnTimer = 0.55;
      boss.attackCooldown = 0.8;
      boss.attackState = 'idle';
      boss.vx *= 1.32;
      this.hitstopTimer = 0.065;
      this.addTrauma(0.58);
      this.triggerScreenFlash(COLORS.coral, 0.28);
      this.pool.shockwave(boss.x, boss.y, COLORS.coral, 190, 5);
      this.pool.burst(boss.x, boss.y, COLORS.amber, 28, 120, 360);
      this.pool.floatText(boss.x, boss.y - 36, 'PHASE II OVERDRIVE', COLORS.amber, 1.35);
      arcadeAudio.playExplosion();
      // Reward player with a guaranteed power-up drop at phase shift
      this.maybeSpawnPowerUp(boss.x, boss.y + boss.h / 2, true);
    }

    if (boss.hp <= 0) {
      boss.dying = true;
      boss.deathTimer = 0.7;
      boss.attackState = 'idle';
      this.bossBeams = [];
      this.bossProjectiles = [];
      this.hitstopTimer = 0.07;
      this.addTrauma(0.8);
      this.triggerScreenFlash(COLORS.white, 0.35);
      arcadeAudio.playExplosion();
      this.pool.shockwave(boss.x, boss.y, COLORS.amber, 240, 6);
      this.pool.burst(boss.x, boss.y, COLORS.coral, 36, 130, 420);
      this.addScore(1500 * Math.max(1, Math.floor(this.stage / 5)), boss.x, boss.y, COLORS.amber, 1.5);
    } else {
      this.addScore(75, hitX, hitY, COLORS.coral, 0.9);
    }
  }

  private updateBoss(dt: number): void {
    const boss = this.boss;
    if (!boss) return;

    // Delayed ghost bar smoothly drains toward real HP
    boss.ghostHp += (boss.hp - boss.ghostHp) * Math.min(1, dt * 3.5);
    boss.hitFlash = Math.max(0, boss.hitFlash - dt);
    boss.invulnTimer = Math.max(0, boss.invulnTimer - dt);
    boss.squashX += (1 - boss.squashX) * Math.min(1, dt * 12);
    boss.squashY += (1 - boss.squashY) * Math.min(1, dt * 12);
    boss.wingAngle += dt * (boss.phase === 2 ? 3.8 : 2.1);

    if (boss.dying) {
      boss.deathTimer -= dt;
      if (Math.random() < 0.55) {
        const ox = (Math.random() - 0.5) * boss.w;
        const oy = (Math.random() - 0.5) * boss.h;
        this.pool.burst(boss.x + ox, boss.y + oy, COLORS.coral, 10, 60, 220);
      }
      if (boss.deathTimer <= 0) {
        this.bossesDefeated += 1;
        this.boss = null;
        this.bricks = [];
        this.stageBanner = `BOSS DEFEATED`;
        this.stageBannerTimer = 1.9;
        arcadeAudio.playStageClear();
        this.stageClearDelay = 1.4;
      }
      return;
    }

    // Horizontal patrol (slower during beam sweep)
    const speedFactor = boss.attackState === 'firing' && boss.activeAttack === 'laser_sweep' ? 0.18 : 1;
    boss.x += boss.vx * speedFactor * dt;
    const minX = WALL_PADDING + boss.w / 2 + 24;
    const maxX = ARENA_WIDTH - WALL_PADDING - boss.w / 2 - 24;
    if (boss.x < minX) {
      boss.x = minX;
      boss.vx = Math.abs(boss.vx);
    } else if (boss.x > maxX) {
      boss.x = maxX;
      boss.vx = -Math.abs(boss.vx);
    }

    // Subtle hover bob
    boss.y = PLAYFIELD_TOP + 112 + Math.sin(this.elapsedTime * 2.1) * 10;

    // Attack state machine with visible windup telegraphs
    if (boss.attackState === 'idle') {
      boss.attackCooldown -= dt;
      if (boss.attackCooldown <= 0) {
        boss.activeAttack = selectBossAttackPattern(boss);
        boss.patternIndex += 1;
        boss.attackState = 'telegraph';
        boss.stateTimer = boss.activeAttack === 'laser_sweep' ? 0.72 : 0.52;
        boss.telegraphTargetX = this.paddle.x;
        arcadeAudio.playBossTelegraph();

        if (boss.activeAttack === 'laser_sweep') {
          this.bossBeams.push({
            x: this.paddle.x,
            w: boss.phase === 2 ? 48 : 38,
            state: 'telegraph',
            timer: 0.72,
            duration: 0.72,
            color: COLORS.coral,
          });
          if (boss.archetype === 'nexus' && boss.phase === 2) {
            const altX = Math.max(120, Math.min(ARENA_WIDTH - 120, ARENA_WIDTH - this.paddle.x));
            this.bossBeams.push({
              x: altX,
              w: 40,
              state: 'telegraph',
              timer: 0.72,
              duration: 0.72,
              color: COLORS.coral,
            });
          }
        }
      }
    } else if (boss.attackState === 'telegraph') {
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        boss.attackState = 'firing';
        this.executeBossAttack(boss);
        boss.stateTimer = boss.activeAttack === 'laser_sweep' ? 0.45 : 0.25;
      }
    } else if (boss.attackState === 'firing') {
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        boss.attackState = 'idle';
        boss.activeAttack = null;
        boss.attackCooldown = boss.phase === 2 ? 1.85 : 2.65;
      }
    }
  }

  private executeBossAttack(boss: BossEntity): void {
    if (boss.activeAttack === 'aimed_volley') {
      const count = boss.phase === 2 ? 5 : 3;
      const baseAngle = Math.atan2(this.paddle.y - boss.y, boss.telegraphTargetX - boss.x);
      for (let i = 0; i < count; i++) {
        const spread = (i - (count - 1) / 2) * 0.2;
        const speed = boss.phase === 2 ? 315 : 265;
        this.bossProjectiles.push({
          x: boss.x,
          y: boss.y + boss.h * 0.45,
          vx: Math.cos(baseAngle + spread) * speed,
          vy: Math.sin(baseAngle + spread) * speed,
          radius: 7,
          color: COLORS.coral,
          kind: 'orb',
        });
      }
      this.pool.directionalSparks(boss.x, boss.y + boss.h * 0.45, 0, 1, COLORS.coral, 10);
    } else if (boss.activeAttack === 'spread_ring') {
      const count = boss.phase === 2 ? 7 : 5;
      for (let i = 0; i < count; i++) {
        const angle = Math.PI * 0.2 + (Math.PI * 0.6 * i) / (count - 1);
        const speed = boss.phase === 2 ? 290 : 245;
        this.bossProjectiles.push({
          x: boss.x,
          y: boss.y + boss.h * 0.4,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 6,
          color: COLORS.amber,
          kind: 'shard',
        });
      }
      this.pool.shockwave(boss.x, boss.y + 10, COLORS.amber, 78, 3);
    } else if (boss.activeAttack === 'drone_summon') {
      const existingDrones = this.bricks.filter((b) => b.isBossDrone).length;
      if (existingDrones < 6) {
        const row = boss.phase === 2 ? 6 : 5;
        const choices = [1, 3, 5, 7, 9];
        let spawned = 0;
        for (const c of choices) {
          if (spawned >= 2) break;
          const occupied = this.bricks.some((b) => Math.abs(b.y - (104 + row * 30)) < 10 && Math.abs(b.x - (34 + c * 75)) < 40);
          if (!occupied) {
            this.bricks.push(
              createBrick(c, row, spawned === 0 ? 'explosive' : 'armored', undefined, undefined, true)
            );
            spawned++;
          }
        }
        this.pool.floatText(boss.x, boss.y + 48, 'DRONES DEPLOYED', COLORS.violet, 1.0);
      }
    }
  }

  private updateBossHazards(dt: number): void {
    const aliveProj: BossProjectile[] = [];
    for (const p of this.bossProjectiles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y > ARENA_HEIGHT + 24 || p.x < WALL_PADDING - 20 || p.x > ARENA_WIDTH - WALL_PADDING + 20) {
        continue;
      }

      const hit = circleRectCollision(
        p.x,
        p.y,
        p.radius,
        this.paddle.x - this.paddle.w / 2,
        this.paddle.y,
        this.paddle.w,
        this.paddle.h
      );
      if (hit.hit) {
        this.damagePaddleFromHazard(p.x, this.paddle.y);
        continue;
      }
      aliveProj.push(p);
    }
    this.bossProjectiles = aliveProj;

    const aliveBeams: BossBeam[] = [];
    for (const beam of this.bossBeams) {
      beam.timer -= dt;
      if (beam.state === 'telegraph' && beam.timer <= 0) {
        beam.state = 'active';
        beam.duration = 0.42;
        beam.timer = 0.42;
        this.addTrauma(0.28);
        arcadeAudio.playExplosion();
      } else if (beam.state === 'active') {
        const overlapsPaddle =
          Math.abs(this.paddle.x - beam.x) < this.paddle.w / 2 + beam.w * 0.42;
        if (overlapsPaddle && this.invulnFlashTimer <= 0) {
          this.damagePaddleFromHazard(beam.x, this.paddle.y);
        }
        if (beam.timer <= 0) {
          beam.state = 'fade';
          beam.duration = 0.22;
          beam.timer = 0.22;
        }
      } else if (beam.state === 'fade' && beam.timer <= 0) {
        continue;
      }
      aliveBeams.push(beam);
    }
    this.bossBeams = aliveBeams;
  }

  private damagePaddleFromHazard(hitX: number, hitY: number): void {
    if (this.invulnFlashTimer > 0) return;
    this.pool.burst(hitX, hitY, COLORS.coral, 18, 90, 290);
    this.pool.shockwave(hitX, hitY, COLORS.coral, 80, 3);
    this.handleLifeLost(true);
  }

  private handleLifeLost(fromHazard = false): void {
    this.lives -= 1;
    this.combo = 0;
    this.comboTimer = 0;
    this.invulnFlashTimer = 1.6;
    this.addTrauma(0.65);
    this.triggerScreenFlash(COLORS.coral, 0.28);
    arcadeAudio.playLifeLost();

    if (this.lives <= 0) {
      this.pendingGameOverTimer = 0.55;
      this.pendingVictory = false;
      this.bossBeams = [];
      this.bossProjectiles = [];
      this.emitHud(true);
      return;
    }

    if (!fromHazard) {
      this.drops = [];
      this.laserTimer = Math.min(this.laserTimer, 4);
      this.spawnStuckBall();
    } else if (this.balls.length === 0) {
      this.spawnStuckBall();
    }
    this.emitHud(true);
  }

  private checkStageClear(dt: number): void {
    if (this.stageClearDelay > 0) {
      this.stageClearDelay -= dt;
      if (this.stageClearDelay <= 0) {
        this.stage = this.mode === 'boss_rush' ? this.stage + 5 : this.stage + 1;
        this.addScore(500 * this.stage);
        this.loadStage(this.stage);
        this.emitHud(true);
      }
      return;
    }

    if (this.boss) return;

    const remainingBreakable = this.bricks.filter((b) => b.kind !== 'indestructible').length;
    if (remainingBreakable === 0) {
      this.stageClearDelay = 1.15;
      this.stageBanner = `STAGE ${this.stage} CLEAR`;
      this.stageBannerTimer = 1.3;
      this.addScore(400 + this.lives * 100);
      this.triggerScreenFlash(COLORS.cyan, 0.2);
      arcadeAudio.playStageClear();
      this.emitHud(true);
    }
  }

  private finalizeGameOver(victory: boolean): void {
    this.screen = 'gameover';
    const isNewBest = this.score > getBestScore(this.leaderboard);
    this.runSummary = {
      score: Math.round(this.score),
      bestScore: Math.round(Math.max(this.score, this.bestScore)),
      stage: this.stage,
      mode: this.mode,
      bricksBroken: this.bricksBroken,
      bossesDefeated: this.bossesDefeated,
      maxCombo: this.maxCombo,
      isNewBest,
      qualifiesForBoard: isHighScore(this.score, this.leaderboard),
      savedToBoard: false,
      victory,
    };
    this.syncBodyState();
    this.emitHud(true);
  }

  private emitHud(force: boolean): void {
    const activePowerUps: ActivePowerUpStatus[] = [];
    if (this.laserTimer > 0) {
      activePowerUps.push({ kind: 'laser', remaining: this.laserTimer, duration: LASER_DURATION });
    }
    if (this.wideTimer > 0) {
      activePowerUps.push({ kind: 'wide', remaining: this.wideTimer, duration: WIDE_DURATION });
    }
    if (this.shieldCharges > 0) {
      activePowerUps.push({ kind: 'shield', remaining: this.shieldCharges, duration: 2 });
    }

    const snapshot: HudSnapshot = {
      screen: this.screen,
      mode: this.mode,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      lives: this.lives,
      maxLives: MAX_LIVES,
      stage: this.stage,
      combo: this.combo,
      comboTimer: this.comboTimer / 3.2,
      muted: arcadeAudio.isMuted(),
      activePowerUps,
      shieldCharges: this.shieldCharges,
      ballStuck: this.balls.some((b) => b.stuck),
      boss: this.boss
        ? {
            name: this.boss.name,
            hp: Math.ceil(this.boss.hp),
            maxHp: this.boss.maxHp,
            ghostHp: this.boss.ghostHp,
            phase: this.boss.phase,
            attackLabel: getBossAttackLabel(this.boss.activeAttack),
            isTelegraphing: this.boss.attackState === 'telegraph',
          }
        : null,
      stageBanner: this.stageBanner,
      runSummary: this.runSummary,
    };

    const key = JSON.stringify({
      s: snapshot.screen,
      sc: snapshot.score,
      l: snapshot.lives,
      st: snapshot.stage,
      c: snapshot.combo,
      m: snapshot.muted,
      b: snapshot.boss?.hp,
      bt: snapshot.boss?.isTelegraphing,
      sb: snapshot.stageBanner,
      pu: snapshot.activePowerUps.map((p) => `${p.kind}:${p.remaining.toFixed(1)}`).join(','),
      bs: snapshot.ballStuck,
      rs: snapshot.runSummary?.savedToBoard,
    });

    if (force || key !== this.lastHudKey) {
      this.lastHudKey = key;
      this.callbacks.onHudUpdate(snapshot);
    }
  }

  // ==================== RENDERING ====================

  private render(): void {
    const ctx = this.ctx;
    ctx.save();

    // Draw pre-baked outer arcade cabinet backdrop (single fast blit)
    if (this.bgCanvas) {
      ctx.drawImage(this.bgCanvas, 0, 0);
    } else {
      ctx.fillStyle = '#070a15';
      ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);
    }

    // Apply logical arena transform + camera shake
    ctx.translate(this.viewOffsetX + this.shakeOffsetX, this.viewOffsetY + this.shakeOffsetY);
    ctx.translate((ARENA_WIDTH * this.viewScale) / 2, (ARENA_HEIGHT * this.viewScale) / 2);
    ctx.rotate(this.shakeRot);
    ctx.scale(this.viewScale, this.viewScale);
    ctx.translate(-ARENA_WIDTH / 2, -ARENA_HEIGHT / 2);

    this.renderArenaFrame(ctx);
    this.renderBossBeams(ctx);
    this.renderBricks(ctx);
    this.renderBoss(ctx);
    this.renderDrops(ctx);
    this.renderLasers(ctx);
    this.renderBossProjectiles(ctx);
    this.renderShieldBarrier(ctx);
    this.renderPaddle(ctx);
    this.renderBalls(ctx);
    this.pool.render(ctx);

    // Soft screen hit flash inside arena
    if (this.screenFlashAlpha > 0.01) {
      ctx.fillStyle = this.screenFlashColor;
      ctx.globalAlpha = this.screenFlashAlpha;
      ctx.fillRect(WALL_PADDING, PLAYFIELD_TOP, ARENA_WIDTH - WALL_PADDING * 2, ARENA_HEIGHT - PLAYFIELD_TOP);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private renderArenaFrame(ctx: CanvasRenderingContext2D): void {
    const innerX = WALL_PADDING;
    const innerY = PLAYFIELD_TOP;
    const innerW = ARENA_WIDTH - WALL_PADDING * 2;
    const innerH = ARENA_HEIGHT - PLAYFIELD_TOP;

    // Playfield obsidian floor
    const floorGrad = ctx.createLinearGradient(0, innerY, 0, ARENA_HEIGHT);
    floorGrad.addColorStop(0, '#070c1b');
    floorGrad.addColorStop(1, '#04060d');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(innerX, innerY, innerW, innerH);

    // Calibrated arcade grid lines
    ctx.strokeStyle = this.boss ? 'rgba(255, 59, 127, 0.085)' : COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = innerX + 48; x < innerX + innerW; x += 48) {
      ctx.moveTo(x, innerY);
      ctx.lineTo(x, ARENA_HEIGHT);
    }
    for (let y = innerY + 48; y < ARENA_HEIGHT; y += 48) {
      ctx.moveTo(innerX, y);
      ctx.lineTo(innerX + innerW, y);
    }
    ctx.stroke();

    // Subtle upper ambient glow bar matched to stage mode
    const accent = this.boss ? COLORS.coral : COLORS.cyan;
    const topGlow = ctx.createLinearGradient(0, innerY, 0, innerY + 90);
    topGlow.addColorStop(0, this.boss ? 'rgba(255,59,127,0.16)' : 'rgba(34,229,255,0.11)');
    topGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topGlow;
    ctx.fillRect(innerX, innerY, innerW, 90);

    // Left / Top / Right razor neon bezel rails
    ctx.strokeStyle = 'rgba(130, 175, 255, 0.22)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(innerX, ARENA_HEIGHT);
    ctx.lineTo(innerX, innerY);
    ctx.lineTo(innerX + innerW, innerY);
    ctx.lineTo(innerX + innerW, ARENA_HEIGHT);
    ctx.stroke();

    // Layered outer halo + crisp inner rail (fast, zero shadowBlur stall)
    ctx.strokeStyle = this.boss ? 'rgba(255, 59, 127, 0.24)' : 'rgba(34, 229, 255, 0.22)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(innerX, ARENA_HEIGHT);
    ctx.lineTo(innerX, innerY);
    ctx.lineTo(innerX + innerW, innerY);
    ctx.lineTo(innerX + innerW, ARENA_HEIGHT);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(innerX, ARENA_HEIGHT);
    ctx.lineTo(innerX, innerY);
    ctx.lineTo(innerX + innerW, innerY);
    ctx.lineTo(innerX + innerW, ARENA_HEIGHT);
    ctx.stroke();

    // Corner brackets
    const bLen = 20;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(innerX, innerY + bLen);
    ctx.lineTo(innerX, innerY);
    ctx.lineTo(innerX + bLen, innerY);
    ctx.moveTo(innerX + innerW - bLen, innerY);
    ctx.lineTo(innerX + innerW, innerY);
    ctx.lineTo(innerX + innerW, innerY + bLen);
    ctx.stroke();
  }

  private renderBricks(ctx: CanvasRenderingContext2D): void {
    for (const b of this.bricks) {
      const r = 4;
      const isFlashing = b.flashTimer > 0;
      const x = b.x;
      const y = b.y;
      const w = b.w;
      const h = b.h;

      ctx.save();

      // Fast translucent halo glow instead of expensive shadowBlur
      if (!isFlashing) {
        this.roundRect(ctx, x - 2, y - 2, w + 4, h + 4, r + 1.5);
        ctx.fillStyle = b.color;
        ctx.globalAlpha = b.kind === 'explosive' ? 0.28 + Math.sin(b.pulsePhase * 2) * 0.1 : 0.16;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Base bevel body
      this.roundRect(ctx, x, y, w, h, r);
      ctx.fillStyle = isFlashing ? '#ffffff' : b.color;
      ctx.fill();

      // Dark interior recessed core for crisp neon arcade contrast (avoid washed pastel blocks)
      if (!isFlashing) {
        this.roundRect(ctx, x + 2.5, y + 2.5, w - 5, h - 5, Math.max(2, r - 1));
        ctx.fillStyle = 'rgba(4, 7, 16, 0.38)';
        ctx.fill();

        // Top specular highlight rim
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x + 5, y + 2);
        ctx.lineTo(x + w - 5, y + 2);
        ctx.stroke();

        // Archetype interior glyphs
        if (b.kind === 'explosive') {
          const cx = x + w / 2;
          const cy = y + h / 2;
          const pulse = 0.72 + Math.sin(b.pulsePhase * 2.5) * 0.25;
          ctx.fillStyle = `rgba(255, 210, 120, ${pulse})`;
          ctx.beginPath();
          ctx.moveTo(cx, cy - 6);
          ctx.lineTo(cx + 8, cy);
          ctx.lineTo(cx, cy + 6);
          ctx.lineTo(cx - 8, cy);
          ctx.closePath();
          ctx.fill();
        } else if (b.kind === 'prism') {
          const cx = x + w / 2;
          const cy = y + h / 2;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(cx - 12, cy);
          ctx.lineTo(cx, cy - 6);
          ctx.lineTo(cx + 12, cy);
          ctx.lineTo(cx, cy + 6);
          ctx.closePath();
          ctx.stroke();
        } else if (b.kind === 'indestructible') {
          ctx.fillStyle = 'rgba(200, 218, 255, 0.5)';
          ctx.fillRect(x + 6, y + h / 2 - 1.5, 4, 3);
          ctx.fillRect(x + w - 10, y + h / 2 - 1.5, 4, 3);
        }

        // Armor HP pips inside multi-hit bricks
        if (b.maxHp > 1 && b.kind !== 'indestructible') {
          const pipW = 10;
          const gap = 4;
          const totalW = b.maxHp * pipW + (b.maxHp - 1) * gap;
          const startX = x + (w - totalW) / 2;
          for (let i = 0; i < b.maxHp; i++) {
            ctx.fillStyle = i < b.hp ? '#ffffff' : 'rgba(255,255,255,0.2)';
            ctx.fillRect(startX + i * (pipW + gap), y + h / 2 - 2, pipW, 4);
          }
        }
      }

      ctx.restore();
    }
  }

  private renderBoss(ctx: CanvasRenderingContext2D): void {
    const boss = this.boss;
    if (!boss) return;

    ctx.save();
    ctx.translate(boss.x, boss.y);
    ctx.scale(boss.squashX, boss.squashY);

    if (boss.dying) {
      ctx.globalAlpha = Math.max(0.2, boss.deathTimer / 0.7);
    }

    const hw = boss.w / 2;
    const hh = boss.h / 2;
    const mainColor = boss.hitFlash > 0 ? '#ffffff' : boss.phase === 2 ? COLORS.amber : COLORS.coral;

    // Telegraph laser sightlines toward target
    if (boss.attackState === 'telegraph' && boss.activeAttack === 'aimed_volley') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 59, 127, 0.65)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(0, hh * 0.6);
      ctx.lineTo(boss.telegraphTargetX - boss.x, PADDLE_Y - boss.y);
      ctx.stroke();
      ctx.restore();
    }

    // Soft layered radial glow behind boss chassis
    ctx.fillStyle = boss.phase === 2 ? 'rgba(255, 176, 32, 0.18)' : 'rgba(255, 59, 127, 0.2)';
    ctx.beginPath();
    ctx.ellipse(0, 0, hw + 28, hh + 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rotating flanking turret wings
    const wingPulse = Math.sin(boss.wingAngle) * 5;
    ctx.fillStyle = boss.hitFlash > 0 ? '#ffffff' : '#1b112c';
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = 2.5;

    // Left wing
    ctx.beginPath();
    ctx.moveTo(-hw + 14, -hh + 12);
    ctx.lineTo(-hw - 20, -4 + wingPulse);
    ctx.lineTo(-hw + 14, hh - 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Right wing
    ctx.beginPath();
    ctx.moveTo(hw - 14, -hh + 12);
    ctx.lineTo(hw + 20, -4 + wingPulse);
    ctx.lineTo(hw - 14, hh - 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Main beveled armored chassis
    ctx.beginPath();
    ctx.moveTo(-hw + 18, -hh);
    ctx.lineTo(hw - 18, -hh);
    ctx.lineTo(hw, -hh + 18);
    ctx.lineTo(hw, hh - 16);
    ctx.lineTo(hw - 22, hh);
    ctx.lineTo(-hw + 22, hh);
    ctx.lineTo(-hw, hh - 16);
    ctx.lineTo(-hw, -hh + 18);
    ctx.closePath();
    ctx.fillStyle = boss.hitFlash > 0 ? '#ffffff' : '#120d22';
    ctx.fill();
    ctx.stroke();

    // Central pulsing prism core with halo
    const coreR = boss.attackState === 'telegraph' ? 19 + Math.sin(this.elapsedTime * 36) * 4 : 16;
    ctx.fillStyle = mainColor;
    ctx.globalAlpha = boss.dying ? Math.max(0.15, (boss.deathTimer / 0.7) * 0.35) : 0.32;
    ctx.beginPath();
    ctx.arc(0, 0, coreR + 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = boss.dying ? Math.max(0.2, boss.deathTimer / 0.7) : 1;
    ctx.fillStyle = mainColor;
    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, coreR * 0.42, 0, Math.PI * 2);
    ctx.fill();

    // Extra side eyes for Hydra / Nexus archetypes
    if (boss.archetype !== 'sentinel') {
      ctx.fillStyle = boss.phase === 2 ? COLORS.coral : COLORS.cyan;
      ctx.beginPath();
      ctx.arc(-hw * 0.56, 0, 8, 0, Math.PI * 2);
      ctx.arc(hw * 0.56, 0, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private renderBossBeams(ctx: CanvasRenderingContext2D): void {
    for (const beam of this.bossBeams) {
      ctx.save();
      const top = PLAYFIELD_TOP + 110;
      const h = ARENA_HEIGHT - top;
      if (beam.state === 'telegraph') {
        const pulse = 0.25 + 0.3 * Math.abs(Math.sin(this.elapsedTime * 22));
        ctx.fillStyle = `rgba(255, 59, 127, ${pulse * 0.35})`;
        ctx.fillRect(beam.x - beam.w / 2, top, beam.w, h);

        ctx.strokeStyle = `rgba(255, 59, 127, ${0.4 + pulse})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 10]);
        ctx.beginPath();
        ctx.moveTo(beam.x - beam.w / 2, top);
        ctx.lineTo(beam.x - beam.w / 2, ARENA_HEIGHT);
        ctx.moveTo(beam.x + beam.w / 2, top);
        ctx.lineTo(beam.x + beam.w / 2, ARENA_HEIGHT);
        ctx.stroke();
      } else {
        const alpha = beam.state === 'active' ? 0.92 : Math.max(0, beam.timer / beam.duration);
        ctx.globalAlpha = alpha * 0.35;
        ctx.fillStyle = COLORS.coral;
        ctx.fillRect(beam.x - beam.w * 0.72, top, beam.w * 1.44, h);
        ctx.globalAlpha = alpha;
        ctx.fillRect(beam.x - beam.w / 2, top, beam.w, h);
        ctx.fillStyle = '#fff5f8';
        ctx.fillRect(beam.x - beam.w * 0.22, top, beam.w * 0.44, h);
      }
      ctx.restore();
    }
  }

  private renderBossProjectiles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.bossProjectiles) {
      ctx.save();
      ctx.fillStyle = p.color;
      if (p.kind === 'orb') {
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius + 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 0.42, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx) + Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, -p.radius * 1.4);
        ctx.lineTo(p.radius * 0.9, p.radius);
        ctx.lineTo(-p.radius * 0.9, p.radius);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private renderDrops(ctx: CanvasRenderingContext2D): void {
    for (const d of this.drops) {
      const meta = POWERUP_META[d.kind];
      ctx.save();
      ctx.translate(d.x, d.y);
      const bob = Math.sin(d.phase) * 0.06;
      ctx.scale(1 + bob, 1 - bob);

      this.roundRect(ctx, -d.w / 2 - 2, -d.h / 2 - 2, d.w + 4, d.h + 4, 8);
      ctx.fillStyle = meta.color;
      ctx.globalAlpha = 0.25;
      ctx.fill();
      ctx.globalAlpha = 1;

      this.roundRect(ctx, -d.w / 2, -d.h / 2, d.w, d.h, 6);
      ctx.fillStyle = meta.bg;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = meta.color;
      ctx.stroke();

      ctx.fillStyle = meta.color;
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.label, 0, 0.5);
      ctx.restore();
    }
  }

  private renderLasers(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const l of this.lasers) {
      ctx.fillStyle = 'rgba(34, 229, 255, 0.35)';
      ctx.fillRect(l.x - l.w, l.y - 2, l.w * 2, l.h + 4);
      ctx.fillStyle = l.color;
      ctx.fillRect(l.x - l.w / 2, l.y, l.w, l.h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(l.x - 1, l.y + 1, 2, l.h - 2);
    }
    ctx.restore();
  }

  private renderShieldBarrier(ctx: CanvasRenderingContext2D): void {
    if (this.shieldCharges <= 0 && this.shieldFlash <= 0) return;
    const y = ARENA_HEIGHT - 14;
    ctx.save();
    const alpha = this.shieldCharges > 0 ? 0.72 + Math.sin(this.elapsedTime * 8) * 0.14 : this.shieldFlash;
    ctx.globalAlpha = alpha * 0.32;
    ctx.strokeStyle = COLORS.violet;
    ctx.lineWidth = this.shieldCharges >= 2 ? 12 : 8;
    ctx.beginPath();
    ctx.moveTo(WALL_PADDING + 2, y);
    ctx.lineTo(ARENA_WIDTH - WALL_PADDING - 2, y);
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = this.shieldFlash > 0.2 ? '#ffffff' : COLORS.violet;
    ctx.lineWidth = this.shieldCharges >= 2 ? 4 : 2.5;
    ctx.beginPath();
    ctx.moveTo(WALL_PADDING + 2, y);
    ctx.lineTo(ARENA_WIDTH - WALL_PADDING - 2, y);
    ctx.stroke();
    ctx.restore();
  }

  private renderPaddle(ctx: CanvasRenderingContext2D): void {
    const p = this.paddle;
    ctx.save();
    ctx.translate(p.x, p.y + p.h / 2 + p.recoilY);
    const tilt = Math.max(-0.08, Math.min(0.08, p.vx / 4800));
    ctx.rotate(tilt);
    ctx.scale(p.squashX, p.squashY);

    if (this.invulnFlashTimer > 0 && Math.floor(this.elapsedTime * 16) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    const hw = p.w / 2;
    const hh = p.h / 2;
    const accent = this.laserTimer > 0 ? COLORS.cyan : this.wideTimer > 0 ? COLORS.amber : COLORS.cyan;

    // Laser shoulder cannons when armed
    if (this.laserTimer > 0) {
      ctx.fillStyle = '#153147';
      ctx.strokeStyle = COLORS.cyan;
      ctx.lineWidth = 1.6;
      ctx.fillRect(-hw + 4, -hh - 10, 10, 12);
      ctx.strokeRect(-hw + 4, -hh - 10, 10, 12);
      ctx.fillRect(hw - 14, -hh - 10, 10, 12);
      ctx.strokeRect(hw - 14, -hh - 10, 10, 12);
    }

    // Main metallic neon paddle chassis with fast outer halo
    this.roundRect(ctx, -hw - 4, -hh - 4, p.w + 8, p.h + 8, 10);
    ctx.fillStyle = accent;
    ctx.globalAlpha = p.hitFlash > 0.25 ? 0.5 : 0.22;
    ctx.fill();
    ctx.globalAlpha = this.invulnFlashTimer > 0 && Math.floor(this.elapsedTime * 16) % 2 === 0 ? 0.55 : 1;

    this.roundRect(ctx, -hw, -hh, p.w, p.h, 7);
    ctx.fillStyle = p.hitFlash > 0.25 ? '#ffffff' : '#0f2036';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = accent;
    ctx.stroke();

    // Inner bright core bar
    this.roundRect(ctx, -hw + 14, -3, p.w - 28, 6, 3);
    ctx.fillStyle = '#e8faff';
    ctx.fill();

    // Wing end-caps
    ctx.fillStyle = COLORS.coral;
    ctx.fillRect(-hw + 4, -hh + 3, 6, p.h - 6);
    ctx.fillRect(hw - 10, -hh + 3, 6, p.h - 6);

    ctx.restore();
  }

  private renderBalls(ctx: CanvasRenderingContext2D): void {
    for (const ball of this.balls) {
      // Trail ribbon
      for (let i = 0; i < ball.trail.length; i++) {
        const pt = ball.trail[i];
        const ratio = (i + 1) / (ball.trail.length + 1);
        ctx.save();
        ctx.globalAlpha = ratio * 0.34;
        ctx.fillStyle = COLORS.cyan;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, ball.radius * (0.45 + ratio * 0.5), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Main ball with crisp layered halo
      ctx.save();
      ctx.globalAlpha = ball.flashTimer > 0 ? 0.65 : 0.3;
      ctx.fillStyle = ball.flashTimer > 0 ? '#ffffff' : COLORS.cyan;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius + 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = COLORS.cyan;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
}
