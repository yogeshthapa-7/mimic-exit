import { COLORS, GAME_H, GAME_W, type GameCtx, type PlayerState, type Vec } from './constants';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  gravityFactor: number;
}

export class ParticleSystem {
  particles: Particle[] = [];

  spawn(x: number, y: number, n: number, color: string, spread = 150, life = 0.6, gravityFactor = 0.4) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.random() * spread;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 40,
        life: life * (0.6 + Math.random() * 0.7),
        maxLife: life,
        color,
        size: 2 + Math.random() * 3.5,
        gravityFactor,
      });
    }
  }

  dustPuff(x: number, y: number, n = 6, dir = 0) {
    for (let i = 0; i < n; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 12,
        y,
        vx: dir * 40 + (Math.random() - 0.5) * 90,
        vy: -Math.random() * 60 - 10,
        life: 0.35 + Math.random() * 0.3,
        maxLife: 0.6,
        color: COLORS.dust,
        size: 2.5 + Math.random() * 3,
        gravityFactor: -0.05,
      });
    }
  }

  update(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 500 * p.gravityFactor * dt;
      p.vx *= 1 - 1.6 * dt;
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    for (const p of this.particles) {
      const alpha = Math.min(1, p.life / (p.maxLife * 0.5));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      const s = p.size * (0.4 + alpha * 0.6);
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }

  clear() {
    this.particles.length = 0;
  }
}

// Floating ambient dust in the background
export class AmbientDust {
  private motes: { x: number; y: number; s: number; spd: number; ph: number }[] = [];
  constructor() {
    for (let i = 0; i < 40; i++) {
      this.motes.push({
        x: Math.random() * GAME_W,
        y: Math.random() * GAME_H,
        s: 1 + Math.random() * 2,
        spd: 6 + Math.random() * 14,
        ph: Math.random() * Math.PI * 2,
      });
    }
  }
  draw(ctx: CanvasRenderingContext2D, t: number) {
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (const m of this.motes) {
      const y = (m.y - t * m.spd) % (GAME_H + 40);
      const yy = y < -20 ? y + GAME_H + 40 : y;
      const x = m.x + Math.sin(t * 0.6 + m.ph) * 14;
      ctx.fillRect(x, yy, m.s, m.s);
    }
  }
}

export function drawParallaxBackground(ctx: CanvasRenderingContext2D, camX: number, t: number, dust: AmbientDust) {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, GAME_W, GAME_H);

  // soft radial vignette-ish glow behind level
  const grad = ctx.createRadialGradient(GAME_W / 2, GAME_H / 2, 80, GAME_W / 2, GAME_H / 2, 620);
  grad.addColorStop(0, 'rgba(255,180,120,0.05)');
  grad.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, GAME_W, GAME_H);

  // parallax grid
  const off = (camX * 0.3) % 64;
  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = -off; x < GAME_W; x += 64) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, GAME_H);
  }
  for (let y = 0; y < GAME_H; y += 64) {
    ctx.moveTo(0, y);
    ctx.lineTo(GAME_W, y);
  }
  ctx.stroke();

  // distant floating slabs
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let i = 0; i < 5; i++) {
    const px = ((i * 260 - camX * 0.15) % (GAME_W + 300) + GAME_W + 300) % (GAME_W + 300) - 150;
    const py = 90 + i * 85 + Math.sin(t * 0.4 + i) * 8;
    ctx.fillRect(px, py, 150, 14);
  }

  dust.draw(ctx, t);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawSolid(ctx: CanvasRenderingContext2D, s: { x: number; y: number; w: number; h: number; kind: string }) {
  switch (s.kind) {
    case 'ice':
      ctx.fillStyle = COLORS.iceDark;
      roundRect(ctx, s.x, s.y, s.w, s.h, 4);
      ctx.fill();
      ctx.fillStyle = COLORS.ice;
      roundRect(ctx, s.x + 2, s.y + 2, s.w - 4, Math.min(6, s.h / 3), 3);
      ctx.fill();
      break;
    case 'spring':
      ctx.fillStyle = COLORS.springDark;
      roundRect(ctx, s.x, s.y, s.w, s.h, 6);
      ctx.fill();
      ctx.fillStyle = COLORS.spring;
      roundRect(ctx, s.x + 2, s.y + 2, s.w - 4, s.h - 4, 5);
      ctx.fill();
      ctx.fillStyle = COLORS.springDark;
      for (let i = 1; i < 3; i++) {
        ctx.fillRect(s.x + 4, s.y + (s.h / 3) * i, s.w - 8, 2);
      }
      break;
    case 'crumble':
      ctx.fillStyle = COLORS.crumbleDark;
      roundRect(ctx, s.x, s.y, s.w, s.h, 4);
      ctx.fill();
      ctx.fillStyle = COLORS.crumble;
      ctx.fillRect(s.x + 2, s.y + 2, s.w - 4, s.h - 4);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(s.x + s.w * 0.33, s.y + 2);
      ctx.lineTo(s.x + s.w * 0.4, s.y + s.h - 2);
      ctx.moveTo(s.x + s.w * 0.66, s.y + 2);
      ctx.lineTo(s.x + s.w * 0.6, s.y + s.h - 2);
      ctx.stroke();
      break;
    case 'ghost':
      ctx.fillStyle = COLORS.ghostDark;
      roundRect(ctx, s.x, s.y, s.w, s.h, 4);
      ctx.fill();
      ctx.fillStyle = COLORS.ghost;
      ctx.fillRect(s.x + 2, s.y + 2, s.w - 4, Math.min(6, s.h / 3));
      break;
    default: {
      ctx.fillStyle = COLORS.platformDark;
      roundRect(ctx, s.x, s.y, s.w, s.h, 5);
      ctx.fill();
      ctx.fillStyle = COLORS.platform;
      ctx.fillRect(s.x + 2, s.y + 2, s.w - 4, s.h - 4);
      ctx.fillStyle = COLORS.platformTop;
      ctx.fillRect(s.x + 2, s.y + 2, s.w - 4, 5);
      // subtle brick seams
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      if (s.w > 60) {
        for (let bx = s.x + 40; bx < s.x + s.w - 8; bx += 46) {
          ctx.fillRect(bx, s.y + 7, 2, s.h - 9);
        }
      }
    }
  }
}

export function drawHazard(ctx: CanvasRenderingContext2D, h: { x: number; y: number; w: number; h: number; kind: string }, t: number) {
  if (h.kind === 'saw') {
    const cx = h.x + h.w / 2;
    const cy = h.y + h.h / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 9);
    ctx.fillStyle = COLORS.saw;
    const teeth = 8;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const r = i % 2 === 0 ? h.w / 2 : h.w / 2 - 5;
      const a = (i / (teeth * 2)) * Math.PI * 2;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = COLORS.bg;
    ctx.beginPath();
    ctx.arc(0, 0, h.w * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (h.kind === 'chaser') {
    ctx.fillStyle = '#0f0e14';
    ctx.fillRect(h.x, h.y, h.w, h.h);
    // spikes on the face
    ctx.fillStyle = COLORS.spike;
    for (let y = h.y; y < h.y + h.h; y += 26) {
      ctx.beginPath();
      ctx.moveTo(h.x + h.w, y);
      ctx.lineTo(h.x + h.w - 16, y + 13);
      ctx.lineTo(h.x + h.w, y + 26);
      ctx.fill();
    }
    // angry glowing eye
    const pulse = 0.7 + Math.sin(t * 6) * 0.3;
    ctx.fillStyle = `rgba(224,92,74,${pulse})`;
    ctx.fillRect(h.x + h.w - 60, h.y + h.h / 2 - 8, 22, 16);
    return;
  }

  // triangular spikes
  ctx.fillStyle = COLORS.spike;
  const n = Math.max(1, Math.floor(h.w / 20));
  const step = h.w / n;
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    if (h.kind === 'spike') {
      ctx.moveTo(h.x + i * step, h.y + h.h);
      ctx.lineTo(h.x + i * step + step / 2, h.y);
      ctx.lineTo(h.x + (i + 1) * step, h.y + h.h);
    } else if (h.kind === 'spike_down') {
      ctx.moveTo(h.x + i * step, h.y);
      ctx.lineTo(h.x + i * step + step / 2, h.y + h.h);
      ctx.lineTo(h.x + (i + 1) * step, h.y);
    } else if (h.kind === 'spike_left') {
      ctx.moveTo(h.x, h.y + i * step);
      ctx.lineTo(h.x + h.w, h.y + i * step + step / 2);
      ctx.lineTo(h.x, h.y + (i + 1) * step);
    } else {
      ctx.moveTo(h.x + h.w, h.y + i * step);
      ctx.lineTo(h.x, h.y + i * step + step / 2);
      ctx.lineTo(h.x + h.w, h.y + (i + 1) * step);
    }
    ctx.closePath();
    ctx.fill();
  }
}

export function drawDoor(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t: number, open: boolean) {
  ctx.save();
  // glow
  const glow = ctx.createRadialGradient(x + w / 2, y + h / 2, 4, x + w / 2, y + h / 2, w * 1.6);
  glow.addColorStop(0, open ? 'rgba(227,179,65,0.35)' : 'rgba(227,179,65,0.12)');
  glow.addColorStop(1, 'rgba(227,179,65,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - w, y - h, w * 3, h * 3);

  ctx.fillStyle = '#3a3145';
  roundRect(ctx, x, y, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = open ? COLORS.door : 'rgba(227,179,65,0.5)';
  ctx.lineWidth = 3;
  roundRect(ctx, x, y, w, h, 6);
  ctx.stroke();

  // inner shimmer
  if (open) {
    ctx.fillStyle = `rgba(255,209,102,${0.25 + Math.sin(t * 4) * 0.1})`;
    roundRect(ctx, x + 5, y + 5, w - 10, h - 10, 4);
    ctx.fill();
  }
  ctx.restore();
}

export function drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerState, t: number, gravityDir: 1 | -1) {
  ctx.save();
  ctx.translate(p.x + p.w / 2, p.y + p.h / 2);
  ctx.scale(1, gravityDir);

  // scarf trail (world-space points converted to local)
  if (p.scarf.length > 1) {
    ctx.strokeStyle = COLORS.scarf;
    ctx.lineCap = 'round';
    for (let i = 1; i < p.scarf.length; i++) {
      const a = p.scarf[i - 1];
      const b = p.scarf[i];
      const width = 7 * (1 - i / p.scarf.length) + 1;
      ctx.lineWidth = width;
      ctx.globalAlpha = 1 - i / p.scarf.length;
      ctx.beginPath();
      ctx.moveTo(a.x - (p.x + p.w / 2), a.y - (p.y + p.h / 2));
      ctx.lineTo(b.x - (p.x + p.w / 2), b.y - (p.y + p.h / 2));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // squash & stretch
  const sq = p.squash;
  ctx.scale(1 / sq, sq);

  // mid-air tilt
  const tilt = p.onGround ? 0 : Math.max(-0.25, Math.min(0.25, p.vx / 1400));
  ctx.rotate(tilt * gravityDir);

  // idle breathing
  const breathe = p.onGround && Math.abs(p.vx) < 10 ? Math.sin(t * 3) * 0.02 : 0;
  ctx.scale(1 + breathe, 1 - breathe);

  const w = p.w;
  const h = p.h;
  const bodyY = -h / 2 + 6;

  // legs (running cycle)
  ctx.fillStyle = COLORS.player;
  const legPhase = p.runPhase;
  if (p.onGround && Math.abs(p.vx) > 20) {
    for (const side of [-1, 1]) {
      const ph = legPhase + (side > 0 ? Math.PI : 0);
      const lx = side * 6 + Math.cos(ph) * 7;
      const ly = h / 2 - Math.max(0, Math.sin(ph)) * 7;
      ctx.beginPath();
      ctx.lineWidth = 5;
      ctx.strokeStyle = COLORS.player;
      ctx.moveTo(side * 5, h / 2 - 10);
      ctx.lineTo(lx, ly - 2);
      ctx.stroke();
    }
  } else if (!p.onGround) {
    // tucked legs
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-5, h / 2 - 10);
    ctx.lineTo(-8, h / 2 - 2 + Math.sin(t * 10) * 2);
    ctx.moveTo(5, h / 2 - 10);
    ctx.lineTo(9, h / 2 - 4);
    ctx.stroke();
  } else {
    ctx.fillRect(-9, h / 2 - 8, 7, 8);
    ctx.fillRect(2, h / 2 - 8, 7, 8);
  }

  // body (rounded hooded form)
  ctx.fillStyle = COLORS.player;
  roundRect(ctx, -w / 2, bodyY, w, h - 8, 9);
  ctx.fill();

  // hood tip
  ctx.beginPath();
  ctx.moveTo(-w / 2 + 4, bodyY + 2);
  ctx.quadraticCurveTo(p.facing * 2, bodyY - 8, p.facing * 9 + 4, bodyY + 2);
  ctx.fill();

  // glowing eyes
  const blink = Math.sin(t * 1.7) > 0.97 ? 0.2 : 1;
  ctx.fillStyle = COLORS.playerEye;
  ctx.globalAlpha = blink;
  ctx.fillRect(p.facing * 4 - 5, bodyY + 9, 4, 6);
  ctx.fillRect(p.facing * 4 + 2, bodyY + 9, 4, 6);
  ctx.globalAlpha = 1;

  ctx.restore();
}

export function drawGhostPlatform(ctx: CanvasRenderingContext2D, s: { x: number; y: number; w: number; h: number }, alpha: number) {
  ctx.globalAlpha = alpha;
  drawSolid(ctx, { ...s, kind: 'ghost' });
  ctx.globalAlpha = 1;
}

export function drawWarningFlash(ctx: CanvasRenderingContext2D, g: GameCtx, color: string, alpha: number) {
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  ctx.fillRect(0, 0, GAME_W, GAME_H);
  ctx.globalAlpha = 1;
}
