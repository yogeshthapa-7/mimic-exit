import {
  GAME_H,
  GAME_W,
  PHYS,
  PLAYER_H,
  PLAYER_W,
  clamp,
  rectsOverlap,
  type GameCtx,
  type Hazard,
  type InputState,
  type LevelDef,
  type PlayerState,
  type SfxName,
  type Solid,
  type Trigger,
} from './constants';
import { buildLevel } from './levels';

export class Engine implements GameCtx {
  W = GAME_W;
  H = GAME_H;
  time = 0;
  dt = 0;
  levelIndex = 0;
  level!: LevelDef;
  solids: Solid[] = [];
  hazards: Hazard[] = [];
  triggers: Trigger[] = [];
  gravity: 1 | -1 = 1;
  invertControls = false;
  invertTimer = 0;
  shrink = 0;

  player: PlayerState = Engine.newPlayer();
  deaths = 0;
  elapsed = 0;
  state: 'menu' | 'playing' | 'dead' | 'clear' = 'playing';
  shakeAmount = 0;
  onComplete: (levelIndex: number, time: number, deaths: number) => void = () => {};
  onDeath: () => void = () => {};

  levelState: Record<string, unknown> = {};
  ctx: CanvasRenderingContext2D = null as unknown as CanvasRenderingContext2D;
  private particles: { spawn: (x: number, y: number, n: number, c: string, s?: number, l?: number, gf?: number) => void } | null = null;
  private sfx: (n: SfxName) => void = () => {};

  static newPlayer(): PlayerState {
    return {
      x: 0, y: 0, vx: 0, vy: 0, w: PLAYER_W, h: PLAYER_H,
      onGround: false, facing: 1, squash: 1, dead: false, deadTimer: 0,
      runPhase: 0, scarf: [], gravityDir: 1, coyote: 0, jumpBuffer: 0,
      holdingJump: false, jumpTime: 0,
    };
  }

  setDeps(particles: Engine['particles'], sfx: (n: SfxName) => void) {
    this.particles = particles;
    this.sfx = sfx;
  }

  loadLevel(i: number) {
    this.levelIndex = i;
    this.level = buildLevel(i);
    this.levelState = {};
    this.solids = this.level.platforms.map((s) => ({ ...s }));
    this.hazards = this.level.hazards.map((h) => ({ ...h }));
    this.triggers = this.level.triggers.map((t) => ({ ...t }));
    this.gravity = this.level.gravity;
    this.invertControls = false;
    this.invertTimer = 0;
    this.shrink = 0;
    this.respawnPlayer();
  }

  respawnPlayer() {
    this.player = Engine.newPlayer();
    this.player.x = this.level.spawn.x;
    this.player.y = this.level.spawn.y;
    this.player.scarf = [];
  }

  die() {
    if (this.player.dead) return;
    this.player.dead = true;
    this.player.deadTimer = 0;
    this.deaths++;
    this.shake(10);
    this.play('death');
    this.spawnParticles(this.player.x + this.player.w / 2, this.player.y + this.player.h / 2, 26, '#2a2536', 260, 0.7);
    this.spawnParticles(this.player.x + this.player.w / 2, this.player.y + this.player.h / 2, 10, '#e05c4a', 180, 0.6);
    this.onDeath();
  }

  play(n: SfxName) {
    this.sfx(n);
  }

  shake(a: number) {
    this.shakeAmount = Math.max(this.shakeAmount, a);
  }

  spawnParticles(x: number, y: number, n: number, color: string, spread = 150, life = 0.6) {
    this.particles?.spawn(x, y, n, color, spread, life);
  }

  addSolid(s: Solid) { this.solids.push(s); }
  addHazard(h: Hazard) { this.hazards.push(h); }
  removeSolid(s: Solid) { const i = this.solids.indexOf(s); if (i >= 0) this.solids.splice(i, 1); }
  removeHazard(h: Hazard) { const i = this.hazards.indexOf(h); if (i >= 0) this.hazards.splice(i, 1); }

  st<T>(key: string, dflt: T): T {
    const v = this.levelState[key];
    return v === undefined ? dflt : (v as T);
  }
  setSt(key: string, v: unknown) { this.levelState[key] = v; }

  // ---------- main step ----------
  step(dt: number, input: InputState) {
    this.dt = dt;
    this.time += dt;

    if (this.state === 'playing') this.elapsed += dt;

    if (this.player.dead) {
      this.player.deadTimer += dt;
      if (this.player.deadTimer > 0.38) {
        this.state = 'playing';
        this.loadLevelKeepStats();
      }
      this.shakeAmount *= Math.pow(0.001, dt);
      return;
    }

    this.updatePlayer(dt, input);
    this.level.update?.(this, dt);

    // level-specific shrink clamp (Level 5)
    const shrink = this.st<number>('l5_shrink', 0);
    if (shrink > 0) {
      this.player.x = clamp(this.player.x, shrink, GAME_W - shrink - this.player.w);
    }

    this.shakeAmount *= Math.pow(0.001, dt);
  }

  loadLevelKeepStats() {
    const deaths = this.deaths;
    const elapsed = this.elapsed;
    this.loadLevel(this.levelIndex);
    this.deaths = deaths;
    this.elapsed = elapsed;
    this.state = 'playing';
  }

  private updatePlayer(dt: number, input: InputState) {
    const p = this.player;
    const g = this.gravity;
    p.gravityDir = g;

    // controls (possibly inverted)
    let left = input.left;
    let right = input.right;
    if (this.invertControls) {
      [left, right] = [right, left];
    }

    // horizontal
    const dir = (right ? 1 : 0) - (left ? 1 : 0);
    const accel = p.onGround ? PHYS.accel : PHYS.airAccel;
    if (dir !== 0) {
      p.vx += dir * accel * dt;
      p.vx = clamp(p.vx, -PHYS.maxSpeed, PHYS.maxSpeed);
      p.facing = dir as 1 | -1;
    } else {
      const fr = (p.onGround && this.standingOnIce() ? PHYS.iceFriction : PHYS.friction) * dt;
      if (Math.abs(p.vx) <= fr) p.vx = 0;
      else p.vx -= Math.sign(p.vx) * fr;
    }

    // coyote + buffering
    if (p.onGround) p.coyote = PHYS.coyoteTime;
    else p.coyote -= dt;
    if (input.jumpPressed) p.jumpBuffer = PHYS.jumpBufferTime;
    else p.jumpBuffer -= dt;

    // jump
    if (p.jumpBuffer > 0 && p.coyote > 0) {
      p.vy = PHYS.jumpVel * g;
      p.jumpBuffer = 0;
      p.coyote = 0;
      p.onGround = false;
      p.holdingJump = true;
      p.jumpTime = 0;
      p.squash = 0.68; // stretched
      this.play('jump');
      this.particles &&
        (p.gravityDir === 1
          ? this.dust(p.x + p.w / 2, p.y + p.h, 6)
          : this.dust(p.x + p.w / 2, p.y, 6));
    }
    p.holdingJump = input.jump;
    // variable jump height
    if (p.vy * g < 0 && !input.jump) {
      // extra gravity when jump released early
      p.vy += PHYS.gravity * PHYS.jumpCut * dt * g;
    }
    // gravity
    p.vy += PHYS.gravity * g * dt * (p.vy * g > 0 ? 1.15 : 1);
    p.vy = clamp(p.vy, -PHYS.maxFall, PHYS.maxFall);

    // integrate + collide
    this.moveAndCollide(dt);

    // scarf trail
    const headX = p.x + p.w / 2 - p.facing * 6;
    const headY = p.y + 12;
    p.scarf.unshift({ x: headX, y: headY });
    if (p.scarf.length > 12) p.scarf.pop();

    // run phase
    if (p.onGround && Math.abs(p.vx) > 20) {
      p.runPhase += dt * Math.abs(p.vx) * 0.055;
      if (Math.random() < dt * 8) this.dust(p.x + p.w / 2 - p.facing * 10, p.gravityDir === 1 ? p.y + p.h : p.y, 1);
    }

    // squash recovery
    const targetSq = 1;
    p.squash += (targetSq - p.squash) * Math.min(1, dt * 12);

    // hazards
    const body = { x: p.x, y: p.y, w: p.w, h: p.h };
    for (const h of this.hazards) {
      if (rectsOverlap(body, h)) {
        this.die();
        return;
      }
    }

    // out of bounds = death
    if (p.y > GAME_H + 60 || p.y < -80) {
      this.die();
      return;
    }

    // triggers
    for (const tr of this.triggers) {
      if (rectsOverlap(body, tr)) {
        if (tr.kind === 'gravity_gate') {
          if (!tr.once) {
            tr.once = true;
            this.gravity = (this.gravity * -1) as 1 | -1;
            p.vy = 0;
            this.play('gate');
            this.shake(5);
            this.spawnParticles(p.x + p.w / 2, p.y + p.h / 2, 14, '#7ec8a9', 200);
          }
        }
      }
    }

    // door
    const d = this.level.door;
    const dw = d.w ?? 50;
    const dh = d.h ?? 70;
    if (rectsOverlap(body, { x: d.x, y: d.y, w: dw, h: dh })) {
      this.state = 'clear';
      this.play('clear');
      this.spawnParticles(d.x + dw / 2, d.y + dh / 2, 24, '#e3b341', 220, 0.9);
      this.onComplete(this.levelIndex, this.elapsed, this.deaths);
    }
  }

  private standingOnIce(): boolean {
    const p = this.player;
    for (const s of this.solids) {
      if (s.kind === 'ice' && p.x + p.w > s.x && p.x < s.x + s.w && Math.abs(p.y + p.h - s.y) < 4 && this.gravity === 1) return true;
      if (s.kind === 'ice' && p.y === s.y + s.h && this.gravity === -1) return true;
    }
    return false;
  }

  private dust(x: number, y: number, n: number) {
    this.particles && this.particles.spawn(x, y, n, 'rgba(255,255,255,0.14)', 40, 0.4, -0.05);
  }

  private moveAndCollide(dt: number) {
    const p = this.player;
    const g = this.gravity;

    // X axis
    p.x += p.vx * dt;
    for (const s of this.solids) {
      if (this.overlapSolid(s)) {
        if (p.vx > 0) p.x = s.x - p.w;
        else if (p.vx < 0) p.x = s.x + s.w;
        p.vx = 0;
      }
    }

    // Y axis
    p.y += p.vy * dt;
    p.onGround = false;
    for (const s of this.solids) {
      if (this.overlapSolid(s)) {
        const movingDown = g === 1 ? p.vy > 0 : p.vy < 0;
        if (movingDown) {
          if (g === 1) {
            p.y = s.y - p.h;
            p.onGround = true;
          } else {
            p.y = s.y + s.h;
            p.onGround = true;
          }
          // landing feedback
          if (Math.abs(p.vy) > 260) {
            p.squash = 1.35;
            this.play('land');
            this.dust(p.x + p.w / 2, g === 1 ? p.y + p.h : p.y, 5);
            if (Math.abs(p.vy) > 700) this.shake(3);
          }
          p.vy = 0;
          // special solid kinds on landing
          if (s.kind === 'spring') {
            p.vy = PHYS.springVel * g;
            p.onGround = false;
            p.squash = 0.6;
            this.play('bounce');
            this.spawnParticles(p.x + p.w / 2, g === 1 ? s.y : s.y + s.h, 10, '#e3b341');
          }
        } else if (!movingDown && p.vy !== 0) {
          if (g === 1) p.y = s.y + s.h;
          else p.y = s.y - p.h;
          p.vy = 0;
        }
      }
    }
  }

  private overlapSolid(s: Solid): boolean {
    const p = this.player;
    return p.x < s.x + s.w && p.x + p.w > s.x && p.y < s.y + s.h && p.y + p.h > s.y;
  }
}
