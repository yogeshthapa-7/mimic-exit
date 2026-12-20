import { COLORS, GAME_H, GAME_W, PLAYER_H, PLAYER_W, TILE, type GameCtx, type LevelDef, type Solid } from './constants';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function asLevel(o: any): LevelDef { return o as LevelDef; }

// ---------- shared building blocks ----------
const W = GAME_W;
const H = GAME_H;

function ground(x: number, w: number, y = H - TILE, h = TILE): Solid {
  return { x, y, w, h, kind: 'normal' };
}
function plat(x: number, y: number, w: number, h = 24): Solid {
  return { x, y, w, h, kind: 'normal' };
}
function spikes(x: number, y: number, w: number, kind: 'spike' | 'spike_down' | 'spike_left' | 'spike_right' = 'spike') {
  return { x, y, w, h: kind === 'spike' || kind === 'spike_down' ? 22 : w, kind };
}

// ============================================================
// LEVEL 1 — FALSE SECURITY
// The floor tile midway across the big pit silently slides away
// as you approach, forcing a mid-jump correction.
// ============================================================
function level1(): LevelDef {
  const slide: Solid = { x: W / 2 - 60, y: H - TILE, w: 120, h: TILE, kind: 'normal' };
  return {
    name: 'False Security',
    hint: 'A nice easy first jump. Right?',
    spawn: { x: 60, y: H - TILE - PLAYER_H },
    door: { x: W - 110, y: H - TILE - 70, w: 50, h: 70 },
    gravity: 1,
    platforms: [
      ground(0, 340),
      { ...slide, kind: 'normal' },
      ground(W / 2 + 60, W / 2 - 60),
    ],
    hazards: [],
    triggers: [],
    update(g: GameCtx, _dt: number) {
      const t = g.st<boolean>('l1_triggered', false);
      if (!t && g.player.x > 390 && g.player.x < 470 && g.player.y > H - TILE - 80) {
        g.setSt('l1_triggered', true);
        g.setSt('l1_slide', true);
        g.play('trap');
        g.shake(4);
        g.spawnParticles(slide.x + slide.w / 2, slide.y + 10, 14, COLORS.platformDark);
      }
      const sliding = g.st<boolean>('l1_slide', false);
      if (sliding) {
        const s = g.solids.find((s) => s.kind !== 'ice' && s.x === slide.x);
        if (s) {
          s.y += 320 * g.dt;
          s.dx = 0;
          if (s.y > H + 20) g.removeSolid(s);
        }
      }
    },
  } as LevelDef;
}

// ============================================================
// LEVEL 2 — THE HELPFUL CEILING
// Ceiling spikes drop behind you to force momentum; the door
// scoots 150px right the first time you touch it.
// ============================================================
function level2(): LevelDef {
  const dropSpikes = [
    { x: 250, y: 0, w: 120, h: 22, kind: 'spike_down' as const },
    { x: 430, y: 0, w: 120, h: 22, kind: 'spike_down' as const },
    { x: 610, y: 0, w: 120, h: 22, kind: 'spike_down' as const },
  ];
  return {
    name: 'The Helpful Ceiling',
    hint: 'Keep moving. The ceiling has opinions.',
    spawn: { x: 40, y: H - TILE - PLAYER_H },
    door: { x: W - 220, y: H - TILE - 70, w: 50, h: 70 },
    gravity: 1,
    platforms: [
      ground(0, W),
      plat(230, H - TILE - 120, 120),
      plat(500, H - TILE - 180, 120),
    ],
    hazards: [],
    triggers: [],
    update(g: GameCtx) {
      // drop ceiling spikes as player passes
      const dropped = g.st<number>('l2_dropped', -1);
      const spikeList = g.st<{ x: number; y: number; w: number; vy: number }[]>('l2_spikes', []);
      const thresholds = [250, 430, 610];
      for (let i = 0; i < thresholds.length; i++) {
        if (dropped < i && g.player.x > thresholds[i] + 40) {
          g.setSt('l2_dropped', i);
          spikeList.push({ x: thresholds[i], y: 0, w: 120, vy: 0 });
          g.play('trap');
          g.shake(3);
        }
      }
      for (const s of spikeList) {
        if (s.y < 140) {
          s.vy += 1600 * g.dt;
          s.y += s.vy * g.dt;
          if (s.y >= 140) {
            s.y = 140;
            g.shake(5);
            g.spawnParticles(s.x + s.w / 2, s.y, 10, COLORS.spike);
          }
        }
      }
      g.setSt('l2_spikes', spikeList);
      // dynamic hazards for spike collision
      const hz = spikeList.map((s) => ({ x: s.x, y: s.y, w: s.w, h: 22, kind: 'spike_down' as const }));
      g.hazards.length = 0;
      g.hazards.push(...hz);
      // door scoot
      if (!g.st<boolean>('l2_scooted', false)) {
        const door = g.level.door;
        const p = g.player;
        if (
          p.x < door.x + (door.w ?? 50) + 4 + 50 && p.x + p.w > door.x - 54 &&
          p.y < door.y + (door.h ?? 70) + 54 && p.y + p.h > door.y - 54
        ) {
          g.setSt('l2_scooted', true);
          door.x = Math.min(W - 70, door.x + 150);
          g.play('gate');
          g.shake(6);
          g.spawnParticles(door.x, door.y + 30, 12, COLORS.accent);
        }
      }
    },
    drawOver(g: GameCtx) {
      const spikeList = g.st<{ x: number; y: number; w: number }[]>('l2_spikes', []);
      for (const s of spikeList) {
        // stalks from ceiling
        g.ctx.fillStyle = 'rgba(255,255,255,0.08)';
        g.ctx.fillRect(s.x + s.w / 2 - 2, 0, 4, s.y);
      }
    },
  } as unknown as LevelDef;
}

// ============================================================
// LEVEL 3 — REVERSE PSYCHOLOGY
// Flash warning, controls invert for 3s over narrow stones.
// ============================================================
function level3(): LevelDef {
  return {
    name: 'Reverse Psychology',
    hint: 'Trust nothing. Especially your thumbs.',
    spawn: { x: 40, y: H - TILE - PLAYER_H },
    door: { x: W - 100, y: H - TILE - 70, w: 50, h: 70 },
    gravity: 1,
    platforms: [
      ground(0, 200),
      plat(230, H - TILE - 60, 90),
      plat(370, H - TILE - 100, 90),
      plat(510, H - TILE - 70, 90),
      plat(650, H - TILE - 110, 90),
      ground(W - 190, 190),
    ],
    hazards: [spikes(200, H - TILE - 22, 30), spikes(320, H - TILE - 22, 50), spikes(460, H - TILE - 22, 50), spikes(600, H - TILE - 22, 50), spikes(740, H - TILE - 22, 60)],
    triggers: [],
    update(g: GameCtx) {
      const active = g.st<boolean>('l3_active', false);
      const done = g.st<boolean>('l3_done', false);
      if (!active && !done && g.player.x > W / 2 - 40) {
        g.setSt('l3_active', true);
        g.setSt('l3_timer', 3.0);
        g.invertControls = true;
        g.play('gate');
        g.shake(5);
      }
      if (active) {
        let timer = g.st<number>('l3_timer', 0);
        timer -= g.dt;
        g.setSt('l3_timer', timer);
        if (timer <= 0) {
          g.setSt('l3_active', false);
          g.setSt('l3_done', true);
          g.invertControls = false;
          g.play('unlock');
        }
      }
    },
    drawOver(g: GameCtx) {
      const active = g.st<boolean>('l3_active', false);
      if (active) {
        const timer = g.st<number>('l3_timer', 0);
        const flash = Math.sin(g.time * 18) > 0;
        if (flash) {
          g.ctx.fillStyle = 'rgba(224,92,74,0.15)';
          g.ctx.fillRect(0, 0, W, H);
        }
        g.ctx.fillStyle = COLORS.danger;
        g.ctx.font = 'bold 26px system-ui, sans-serif';
        g.ctx.textAlign = 'center';
        g.ctx.fillText('CONTROLS REVERSED!', W / 2, 70);
        g.ctx.font = 'bold 18px system-ui, sans-serif';
        g.ctx.fillText(timer.toFixed(1) + 's', W / 2, 98);
        g.ctx.textAlign = 'left';
      }
    },
  } as unknown as LevelDef;
}

// ============================================================
// LEVEL 4 — SPRING-LOADED BETRAYAL
// Safe platforms become hyper-bouncy trampolines launching you
// into ceiling spikes unless steered around.
// ============================================================
function level4(): LevelDef {
  const trapPlats = [
    { x: 180, y: H - TILE - 100, w: 130 },
    { x: 400, y: H - TILE - 160, w: 130 },
    { x: 620, y: H - TILE - 100, w: 130 },
  ];
  return {
    name: 'Spring-Loaded Betrayal',
    hint: 'Bounce pads are only your friend if you say please.',
    spawn: { x: 40, y: H - TILE - PLAYER_H },
    door: { x: W - 100, y: H - TILE - 160, w: 50, h: 70 },
    gravity: 1,
    platforms: [
      ground(0, W),
      ...trapPlats.map((p) => ({ ...p, h: 22, kind: 'spring' as const })),
      plat(W - 160, H - TILE - 160, 110),
    ],
    hazards: [
      spikes(140, 140, 300, 'spike_down'),
      spikes(520, 140, 300, 'spike_down'),
    ],
    triggers: [],
  } as unknown as LevelDef;
}

// ============================================================
// LEVEL 5 — THE SHRINKING ROOM
// Walls close in; a fake floor block collapses under pressure.
// ============================================================
function level5(): LevelDef {
  return {
    name: 'The Shrinking Room',
    hint: 'Claustrophobia: the level.',
    spawn: { x: 60, y: H - TILE - PLAYER_H },
    door: { x: W - 220, y: H - TILE - 70, w: 50, h: 70 },
    gravity: 1,
    platforms: [
      ground(0, W),
      plat(W / 2 - 60, H - TILE - 130, 120),
      plat(W / 2 + 140, H - TILE - 130, 120),
    ],
    hazards: [],
    triggers: [],
    update(g: GameCtx) {
      if (!g.st<boolean>('l5_started', false) && g.player.x > W / 2 - 60) {
        g.setSt('l5_started', true);
        g.play('trap');
        g.shake(4);
      }
      if (g.st<boolean>('l5_started', false)) {
        let shrink = g.st<number>('l5_shrink', 0);
        shrink = Math.min(160, shrink + 55 * g.dt);
        g.setSt('l5_shrink', shrink);
        // fake floor collapse when walls nearly closed
        if (shrink > 120 && !g.st<boolean>('l5_collapsed', false)) {
          g.setSt('l5_collapsed', true);
          const s = g.solids.find((s) => s.x === W / 2 - 60 && s.y === H - TILE - 130);
          if (s) {
            g.removeSolid(s);
            g.play('crumble');
            g.shake(6);
            g.spawnParticles(s.x + s.w / 2, s.y + 10, 20, COLORS.crumble);
          }
        }
      }
    },
    drawOver(g: GameCtx) {
      const shrink = g.st<number>('l5_shrink', 0);
      if (shrink > 0) {
        g.ctx.fillStyle = '#3a3145';
        g.ctx.fillRect(0, 0, shrink, H);
        g.ctx.fillRect(W - shrink, 0, shrink, H);
        g.ctx.strokeStyle = 'rgba(227,179,65,0.4)';
        g.ctx.lineWidth = 3;
        g.ctx.beginPath();
        g.ctx.moveTo(shrink, 0);
        g.ctx.lineTo(shrink, H);
        g.ctx.moveTo(W - shrink, 0);
        g.ctx.lineTo(W - shrink, H);
        g.ctx.stroke();
      }
    },
  } as unknown as LevelDef;
}

// ============================================================
// LEVEL 6 — GRAVITY FLIP
// Mid-level glowing gate inverts gravity; upside-down platforming.
// ============================================================
function level6(): LevelDef {
  return {
    name: 'Gravity Flip',
    hint: 'Up is a suggestion.',
    spawn: { x: 40, y: H - TILE - PLAYER_H },
    door: { x: W - 110, y: TILE + 10, w: 50, h: 70 },
    gravity: 1,
    platforms: [
      ground(0, W, H - TILE),
      // ceiling strip for upside-down part
      { x: 0, y: 0, w: W, h: TILE, kind: 'normal' },
      plat(230, H - TILE - 130, 130),
      plat(430, H - TILE - 200, 130),
      plat(630, H - TILE - 130, 130),
      // ceiling platforms (used when gravity is inverted)
      plat(230, TILE + 30, 130),
      plat(430, TILE + 100, 130),
      plat(630, TILE + 30, 130),
    ],
    hazards: [
      spikes(W / 2 - 60, H - TILE - 22, 120),
      spikes(W / 2 - 60, TILE, 120, 'spike_down'),
    ],
    triggers: [{ x: W / 2 - 20, y: 60, w: 40, h: H - 120, kind: 'gravity_gate' }],
    update(g: GameCtx) {
      // gravity gate handled in engine
    },
  } as unknown as LevelDef;
}

// ============================================================
// LEVEL 7 — GHOST PLATFORMS
// Platforms vanish when you jump off them; fake door spawns a
// sawblade, real door drops from above.
// ============================================================
function level7(): LevelDef {
  return {
    name: 'Ghost Platforms',
    hint: 'Commitment issues, the level.',
    spawn: { x: 40, y: H - TILE - PLAYER_H },
    door: { x: W - 200, y: H - TILE - 70, w: 50, h: 70 },
    gravity: 1,
    platforms: [
      ground(0, W),
      { x: 200, y: H - TILE - 110, w: 110, h: 22, kind: 'ghost' },
      { x: 380, y: H - TILE - 170, w: 110, h: 22, kind: 'ghost' },
      { x: 560, y: H - TILE - 230, w: 110, h: 22, kind: 'ghost' },
    ],
    hazards: [],
    triggers: [],
    update(g: GameCtx) {
      // Fake door: when player overlaps the door position, spawn saw and drop real door
      if (!g.st<boolean>('l7_faked', false)) {
        const door = g.level.door;
        const p = g.player;
        if (p.x < door.x + (door.w ?? 50) + 6 && p.x + p.w > door.x - 6 && p.y < door.y + (door.h ?? 70) + 6 && p.y + p.h > door.y - 6) {
          g.setSt('l7_faked', true);
          g.play('saw');
          g.shake(6);
          g.setSt('l7_saw', { x: door.x - 90, y: H - TILE - 40, r: 26, vx: 130 });
          // real door drops from above after a delay
          g.setSt('l7_realdrop', 0.6);
        }
      } else {
        const saw = g.st<{ x: number; y: number; r: number; vx: number } | null>('l7_saw', null);
        if (saw) {
          saw.x += saw.vx * g.dt;
          if (saw.x > W - 40 || saw.x < 20) saw.vx *= -1;
          g.setSt('l7_saw', saw);
          // dynamic hazard
          g.hazards.length = 0;
          g.hazards.push({ x: saw.x - saw.r, y: H - TILE - saw.r * 2 + 10, w: saw.r * 2, h: saw.r * 2, kind: 'saw' });
        }
        let drop = g.st<number>('l7_realdrop', -1);
        if (drop > 0) {
          drop -= g.dt;
          g.setSt('l7_realdrop', drop);
          if (drop <= 0) {
            const realDoor = { x: W - 90, y: -80, w: 50, h: 70 };
            g.level.door = realDoor;
            g.setSt('l7_realdoor', realDoor);
            g.play('gate');
          }
        }
        const realDoor = g.st<{ x: number; y: number; w: number; h: number } | null>('l7_realdoor', null);
        if (realDoor && realDoor.y < H - TILE - 70) {
          realDoor.y = Math.min(H - TILE - 70, realDoor.y + 300 * g.dt);
          g.level.door = realDoor;
        }
      }
    },
    drawOver(g: GameCtx) {
      const saw = g.st<{ x: number; y: number; r: number } | null>('l7_saw', null);
      if (saw) {
        // draw saw blade at ground level
        const h = { x: saw.x - saw.r, y: H - TILE - saw.r * 2 + 10, w: saw.r * 2, h: saw.r * 2, kind: 'saw' };
        g.ctx.save();
        g.ctx.translate(saw.x, H - TILE - saw.r + 10);
        g.ctx.rotate(g.time * 9);
        g.ctx.fillStyle = COLORS.saw;
        const teeth = 10;
        g.ctx.beginPath();
        for (let i = 0; i < teeth * 2; i++) {
          const r = i % 2 === 0 ? saw.r : saw.r - 6;
          const a = (i / (teeth * 2)) * Math.PI * 2;
          g.ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        g.ctx.closePath();
        g.ctx.fill();
        g.ctx.fillStyle = COLORS.bg;
        g.ctx.beginPath();
        g.ctx.arc(0, 0, saw.r * 0.3, 0, Math.PI * 2);
        g.ctx.fill();
        g.ctx.restore();
        void h;
      }
    },
  } as unknown as LevelDef;
}

// ============================================================
// LEVEL 8 — STICKY & SLIPPERY
// Ice floor + falling blocks that freeze just above head height.
// ============================================================
function level8(): LevelDef {
  const fallers = [
    { x: 300, y: 60, w: 60, h: 26, kind: 'normal' as const },
    { x: 480, y: 60, w: 60, h: 26, kind: 'normal' as const },
    { x: 660, y: 60, w: 60, h: 26, kind: 'normal' as const },
  ];
  return {
    name: 'Sticky & Slippery',
    hint: 'Mind your footing. And your head.',
    spawn: { x: 40, y: H - TILE - PLAYER_H },
    door: { x: W - 100, y: H - TILE - 70, w: 50, h: 70 },
    gravity: 1,
    platforms: [
      ground(0, W),
      { x: 200, y: H - TILE, w: 560, h: TILE, kind: 'ice' },
      ...fallers,
      plat(300, H - TILE - 150, 100),
      plat(640, H - TILE - 190, 100),
    ],
    hazards: [],
    triggers: [],
    update(g: GameCtx) {
      // falling blocks drop when player is underneath, stop just above head height
      const states = g.st<Record<number, number>>('l8_dropped', {});
      const fallersState = g.st<{ x: number; y: number; w: number; h: number; vy: number; stopped: boolean }[]>('l8_fallers', fallers.map((f) => ({ ...f, vy: 0, stopped: false })));
      for (let i = 0; i < fallersState.length; i++) {
        const f = fallersState[i];
        if (!f.stopped && states[i] !== 2) {
          const p = g.player;
          const underMe = p.x + p.w > f.x - 10 && p.x < f.x + f.w + 10;
          if (states[i] === 1 || (underMe && p.x > f.x - 120 && p.x < f.x + f.w + 120)) {
            if (states[i] !== 1) {
              states[i] = 1;
              g.play('trap');
            }
            f.vy += 1300 * g.dt;
            f.y += f.vy * g.dt;
            const stopY = H - TILE - PLAYER_H - f.h - 8;
            if (f.y >= stopY) {
              f.y = stopY;
              f.stopped = true;
              states[i] = 2;
              g.shake(4);
              g.play('crumble');
              g.spawnParticles(f.x + f.w / 2, f.y + f.h, 8, COLORS.platformDark);
            }
          }
        }
      }
      g.setSt('l8_dropped', states);
      g.setSt('l8_fallers', fallersState);
      // sync into solids
      const solids = g.solids;
      for (let i = 0; i < fallersState.length; i++) {
        const f = fallersState[i];
        const target = solids.find((s) => s.x === fallers[i].x && s.h === 26);
        if (target) {
          target.x = f.x;
          target.y = f.y;
        }
      }
    },
  } as unknown as LevelDef;
}

// ============================================================
// LEVEL 9 — THE CHASER
// Giant spiked wall advances from left; one bridge collapses upward.
// ============================================================
function level9(): LevelDef {
  return {
    name: 'The Chaser',
    hint: 'RUN. The wall is not friendly.',
    spawn: { x: 40, y: H - TILE - PLAYER_H },
    door: { x: W - 100, y: H - TILE - 70, w: 50, h: 70 },
    gravity: 1,
    platforms: [
      ground(0, 260),
      // bridge that collapses upward (tiles vanish bottom-up)
      { x: 260, y: H - TILE, w: 200, h: 20, kind: 'crumble' },
      plat(500, H - TILE - 100, 140),
      plat(690, H - TILE - 160, 130),
      ground(W - 140, 140),
    ],
    hazards: [],
    triggers: [],
    update(g: GameCtx) {
      let cx = g.st<number>('l9_chaser', 0);
      if (g.player.x > 100) {
        cx += 145 * g.dt;
        g.setSt('l9_chaser', cx);
      }
      // chaser wall hazard
      g.hazards.length = 0;
      g.hazards.push({ x: cx - 80, y: 0, w: 80, h: H, kind: 'chaser' });
      // bridge collapses upward: tiles disappear one by one from the right end
      const bridge = g.solids.find((s) => s.kind === 'crumble');
      if (bridge && cx > bridge.x + bridge.w - 30) {
        g.removeSolid(bridge);
        g.play('crumble');
        g.shake(5);
        g.spawnParticles(bridge.x + bridge.w / 2, bridge.y, 20, COLORS.crumble);
      }
      // also crumble upper platforms as chaser nears
      for (const p of [...g.solids]) {
        if (p.kind === 'normal' && p.x > 300 && p !== g.solids[0] && cx > p.x + p.w - 20) {
          g.removeSolid(p);
          g.play('crumble');
          g.spawnParticles(p.x + p.w / 2, p.y, 14, COLORS.platformDark);
        }
      }
    },
    drawOver(g: GameCtx) {
      const cx = g.st<number>('l9_chaser', 0);
      if (cx > 0) {
        // draw chaser wall
        g.ctx.fillStyle = '#0f0e14';
        g.ctx.fillRect(cx - 80, 0, 80, H);
        g.ctx.fillStyle = COLORS.spike;
        for (let y = 0; y < H; y += 26) {
          g.ctx.beginPath();
          g.ctx.moveTo(cx, y);
          g.ctx.lineTo(cx - 16, y + 13);
          g.ctx.lineTo(cx, y + 26);
          g.ctx.fill();
        }
        const pulse = 0.7 + Math.sin(g.time * 6) * 0.3;
        g.ctx.fillStyle = `rgba(224,92,74,${pulse})`;
        g.ctx.fillRect(cx - 60, H / 2 - 8, 22, 16);
      }
    },
  } as unknown as LevelDef;
}

// ============================================================
// LEVEL 10 — THE GRAND GAUNTLET
// Shifting floor + gravity flip + door leaps to top platform.
// ============================================================
function level10(): LevelDef {
  return {
    name: 'The Grand Gauntlet',
    hint: 'Everything you learned. At once. Sorry.',
    spawn: { x: 40, y: H - TILE - PLAYER_H },
    door: { x: W - 120, y: H - TILE - 70, w: 50, h: 70 },
    gravity: 1,
    platforms: [
      ground(0, W),
      // shifting floor segment
      { x: 300, y: H - TILE, w: 140, h: TILE, kind: 'normal' },
      plat(550, H - TILE - 110, 120),
      plat(760, H - TILE - 190, 120),
      // ceiling platforms for inverted section
      { x: 0, y: 0, w: W, h: TILE, kind: 'normal' },
      plat(200, TILE + 40, 130),
      plat(430, TILE + 110, 130),
      plat(660, TILE + 40, 130),
    ],
    hazards: [
      spikes(W - 260, 140, 200, 'spike_down'),
    ],
    triggers: [{ x: 480, y: 0, w: 36, h: H, kind: 'gravity_gate' }],
    update(g: GameCtx) {
      // shifting floor: oscillate the 300..440 segment
      const seg = g.solids.find((s) => s.x === 300 && s.y === H - TILE && s.w === 140);
      if (seg) {
        const phase = Math.sin(g.time * 1.4) * 70;
        seg.x = 300 + phase;
        seg.dx = phase;
      }
      // door leap: once player is past gravity gate and back on ground near bottom, door jumps to top platform
      if (!g.st<boolean>('l10_leapt', false) && g.gravity === -1 && g.player.x > 700) {
        g.setSt('l10_leapt', true);
        g.level.door = { x: 790, y: 100, w: 50, h: 70 };
        g.play('gate');
        g.shake(6);
        g.spawnParticles(810, 130, 16, COLORS.accent);
      }
    },
  } as unknown as LevelDef;
}

export const LEVEL_BUILDERS: (() => LevelDef)[] = [
  level1, level2, level3, level4, level5, level6, level7, level8, level9, level10,
];

export function buildLevel(i: number): LevelDef {
  return LEVEL_BUILDERS[i]();
}
