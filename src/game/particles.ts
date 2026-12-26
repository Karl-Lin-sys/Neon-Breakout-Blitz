export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  drag: number;
  gravity: number;
  spark: boolean;
}

export interface Shockwave {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

const MAX_PARTICLES = 512;
const MAX_SHOCKWAVES = 28;
const MAX_FLOATING_TEXT = 48;

/**
 * Zero-GC pre-allocated ring-buffer pool for particles, shockwaves, and score popups.
 */
export class EffectsPool {
  private particles: Particle[] = [];
  private particleCursor = 0;
  private shockwaves: Shockwave[] = [];
  private shockwaveCursor = 0;
  private texts: FloatingText[] = [];
  private textCursor = 0;

  constructor() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        life: 0,
        maxLife: 1,
        color: '#22e5ff',
        drag: 0.96,
        gravity: 0,
        spark: false,
      });
    }
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      this.shockwaves.push({
        active: false,
        x: 0,
        y: 0,
        radius: 0,
        maxRadius: 40,
        life: 0,
        maxLife: 0.35,
        color: '#22e5ff',
        lineWidth: 2,
      });
    }
    for (let i = 0; i < MAX_FLOATING_TEXT; i++) {
      this.texts.push({
        active: false,
        x: 0,
        y: 0,
        vy: -55,
        text: '',
        color: '#ffffff',
        life: 0,
        maxLife: 0.7,
        scale: 1,
      });
    }
  }

  public clear(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) this.particles[i].active = false;
    for (let i = 0; i < MAX_SHOCKWAVES; i++) this.shockwaves[i].active = false;
    for (let i = 0; i < MAX_FLOATING_TEXT; i++) this.texts[i].active = false;
  }

  public burst(
    x: number,
    y: number,
    color: string,
    count = 12,
    speedMin = 70,
    speedMax = 290,
    spark = true
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.size = 2 + Math.random() * 3.5;
      p.maxLife = 0.28 + Math.random() * 0.36;
      p.life = p.maxLife;
      p.color = color;
      p.drag = spark ? 0.92 : 0.95;
      p.gravity = spark ? 260 : 120;
      p.spark = spark;
    }
  }

  public directionalSparks(
    x: number,
    y: number,
    nx: number,
    ny: number,
    color: string,
    count = 6
  ): void {
    const baseAngle = Math.atan2(ny, nx);
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const angle = baseAngle + (Math.random() - 0.5) * 1.3;
      const spd = 90 + Math.random() * 190;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * spd;
      p.vy = Math.sin(angle) * spd;
      p.size = 2 + Math.random() * 2.5;
      p.maxLife = 0.22 + Math.random() * 0.22;
      p.life = p.maxLife;
      p.color = color;
      p.drag = 0.93;
      p.gravity = 180;
      p.spark = true;
    }
  }

  public shockwave(x: number, y: number, color: string, maxRadius = 85, lineWidth = 3): void {
    const s = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % MAX_SHOCKWAVES;
    s.active = true;
    s.x = x;
    s.y = y;
    s.radius = 8;
    s.maxRadius = maxRadius;
    s.maxLife = 0.38;
    s.life = s.maxLife;
    s.color = color;
    s.lineWidth = lineWidth;
  }

  public floatText(x: number, y: number, text: string, color: string, scale = 1): void {
    const t = this.texts[this.textCursor];
    this.textCursor = (this.textCursor + 1) % MAX_FLOATING_TEXT;
    t.active = true;
    t.x = x;
    t.y = y;
    t.vy = -56;
    t.text = text;
    t.color = color;
    t.maxLife = 0.72;
    t.life = t.maxLife;
    t.scale = scale;
  }

  public update(dt: number): void {
    const frameFactor = dt * 60;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      const d = Math.pow(p.drag, frameFactor);
      p.vx *= d;
      p.vy = p.vy * d + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const s = this.shockwaves[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        continue;
      }
      const progress = 1 - s.life / s.maxLife;
      const eased = 1 - Math.pow(1 - progress, 3);
      s.radius = 8 + (s.maxRadius - 8) * eased;
    }

    for (let i = 0; i < MAX_FLOATING_TEXT; i++) {
      const t = this.texts[i];
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= Math.pow(0.92, frameFactor);
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.save();

    // Shockwaves
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const s = this.shockwaves[i];
      if (!s.active) continue;
      const alpha = Math.max(0, s.life / s.maxLife);
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.lineWidth * alpha + 0.5;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      if (p.spark) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size * (0.4 + alpha * 0.6);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.026, p.y - p.vy * 0.026);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        const sz = p.size * alpha + 0.8;
        ctx.fillRect(p.x - sz * 0.5, p.y - sz * 0.5, sz, sz);
      }
    }

    // Floating integer score popups
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < MAX_FLOATING_TEXT; i++) {
      const t = this.texts[i];
      if (!t.active) continue;
      const alpha = Math.min(1, (t.life / t.maxLife) * 1.4);
      ctx.globalAlpha = alpha;
      const size = Math.round(14 * t.scale);
      ctx.font = `700 ${size}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#04060d';
      ctx.fillText(t.text, t.x + 1, t.y + 1.5);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }

    ctx.restore();
  }
}
