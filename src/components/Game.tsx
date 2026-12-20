import { useCallback, useEffect, useRef, useState } from 'react';
import { audio } from '@/game/audio';
import { COLORS, GAME_H, GAME_W, type InputState, type SfxName } from '@/game/constants';
import { Engine } from '@/game/engine';
import { LEVEL_BUILDERS } from '@/game/levels';
import {
  AmbientDust,
  ParticleSystem,
  drawDoor,
  drawHazard,
  drawParallaxBackground,
  drawPlayer,
  drawSolid,
} from '@/game/renderer';

const STORAGE_KEY = 'troll-runner-progress-v1';

interface Progress {
  unlocked: number;
  bestTimes: Record<number, number>;
  bestDeaths: Record<number, number>;
  totalDeaths: number;
  muted: boolean;
}

function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { unlocked: 1, bestTimes: {}, bestDeaths: {}, totalDeaths: 0, muted: false, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return { unlocked: 1, bestTimes: {}, bestDeaths: {}, totalDeaths: 0, muted: false };
}

type Screen = 'menu' | 'playing' | 'clear';

export default function Game() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const particlesRef = useRef(new ParticleSystem());
  const dustRef = useRef(new AmbientDust());
  const inputRef = useRef<InputState>({ left: false, right: false, jump: false, jumpPressed: false });
  const keysRef = useRef<Record<string, boolean>>({});
  const touchRef = useRef({ left: false, right: false, jump: false });

  const [screen, setScreen] = useState<Screen>('menu');
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const [currentLevel, setCurrentLevel] = useState(0);
  const [unlockAll, setUnlockAll] = useState(false);
  const [deaths, setDeaths] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [muted, setMuted] = useState(progress.muted);
  const [hudTimer, setHudTimer] = useState(0);
  const [hudDeaths, setHudDeaths] = useState(0);
  const [clearStats, setClearStats] = useState({ time: 0, deaths: 0, level: 0 });

  const isTouch = useRef(false);
  useEffect(() => {
    isTouch.current = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  }, []);

  const saveProgress = useCallback((p: Progress) => {
    setProgress(p);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch { /* ignore */ }
  }, []);

  const play = useCallback((n: SfxName) => audio.play(n), []);

  // ---------- engine setup ----------
  useEffect(() => {
    const engine = new Engine();
    engine.setDeps(particlesRef.current, play);
    engineRef.current = engine;
    engine.onComplete = (levelIndex, time, levelDeaths) => {
      setClearStats({ time, deaths: levelDeaths, level: levelIndex });
      setScreen('clear');
      const p = loadProgress();
      p.unlocked = Math.max(p.unlocked, Math.min(levelIndex + 2, LEVEL_BUILDERS.length));
      const best = p.bestTimes[levelIndex];
      if (best === undefined || time < best) p.bestTimes[levelIndex] = time;
      const bd = p.bestDeaths[levelIndex];
      if (bd === undefined || levelDeaths < bd) p.bestDeaths[levelIndex] = levelDeaths;
      saveProgress(p);
    };
    engine.onDeath = () => {
      setHudDeaths((d) => d + 1);
      setDeaths((d) => d + 1);
      const p = loadProgress();
      p.totalDeaths = (p.totalDeaths || 0) + 1;
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch { /* ignore */ }
    };
  }, [play, saveProgress]);

  // ---------- keyboard ----------
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' ', 'w', 'a', 's', 'd'].includes(k)) {
        e.preventDefault();
      }
      if (!keysRef.current[k]) {
        if (k === 'arrowup' || k === ' ' || k === 'w') inputRef.current.jumpPressed = true;
        if (k === 'r' && screen === 'playing') {
          const eng = engineRef.current;
          if (eng) {
            eng.loadLevel(eng.levelIndex);
            eng.state = 'playing';
            setDeaths(0);
            setElapsed(0);
            setHudDeaths(0);
            setHudTimer(0);
          }
        }
      }
      keysRef.current[k] = true;
      audio.resume();
    };
    const up = (e: KeyboardEvent) => {
      keysRef.current[e.key.toLowerCase()] = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [screen]);

  // ---------- game loop ----------
  useEffect(() => {
    if (screen !== 'playing') return;
    let raf = 0;
    let last = performance.now();
    const FIXED = 1 / 120;
    let acc = 0;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      let frameDt = Math.min(0.05, (now - last) / 1000);
      last = now;

      const eng = engineRef.current;
      const canvas = canvasRef.current;
      if (!eng || !canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // gather input
      const k = keysRef.current;
      const t = touchRef.current;
      inputRef.current.left = k['arrowleft'] || k['a'] || t.left;
      inputRef.current.right = k['arrowright'] || k['d'] || t.right;
      inputRef.current.jump = k['arrowup'] || k[' '] || k['w'] || t.jump;

      // fixed timestep
      acc += frameDt;
      let steps = 0;
      while (acc >= FIXED && steps < 8) {
        eng.step(FIXED, inputRef.current);
        inputRef.current.jumpPressed = false;
        acc -= FIXED;
        steps++;
      }
      particlesRef.current.update(frameDt);
      setHudTimer(eng.elapsed);
      setHudDeaths(eng.deaths);

      render(ctx, eng, frameDt);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [screen]);

  // ---------- canvas DPI scaling ----------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = GAME_W * dpr;
      canvas.height = GAME_H * dpr;
      const ctx = canvas.getContext('2d');
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [screen]);

  // ---------- level control ----------
  const startLevel = (i: number) => {
    audio.resume();
    const eng = engineRef.current;
    if (!eng) return;
    eng.loadLevel(i);
    eng.state = 'playing';
    eng.deaths = 0;
    eng.elapsed = 0;
    setDeaths(0);
    setElapsed(0);
    setHudDeaths(0);
    setHudTimer(0);
    setCurrentLevel(i);
    particlesRef.current.clear();
    setScreen('playing');
  };

  const render = (ctx: CanvasRenderingContext2D, eng: Engine, frameDt: number) => {
    ctx.clearRect(0, 0, GAME_W, GAME_H);
    ctx.save();
    // shake
    if (eng.shakeAmount > 0.3) {
      ctx.translate(
        (Math.random() - 0.5) * eng.shakeAmount * 2,
        (Math.random() - 0.5) * eng.shakeAmount * 2
      );
    }

    drawParallaxBackground(ctx, eng.player.x, eng.time, dustRef.current);

    // solids
    for (const s of eng.solids) drawSolid(ctx, s);

    // triggers visual (gravity gate)
    for (const tr of eng.triggers) {
      if (tr.kind === 'gravity_gate' && !tr.once) {
        const grad = ctx.createLinearGradient(tr.x, 0, tr.x + tr.w, 0);
        grad.addColorStop(0, 'rgba(126,200,169,0)');
        grad.addColorStop(0.5, `rgba(126,200,169,${0.3 + Math.sin(eng.time * 4) * 0.12})`);
        grad.addColorStop(1, 'rgba(126,200,169,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(tr.x, tr.y, tr.w, tr.h);
      }
    }

    // hazards
    for (const h of eng.hazards) drawHazard(ctx, h, eng.time);

    // level custom under-draw
    eng.level.drawUnder?.(eng);

    // door
    const d = eng.level.door;
    drawDoor(ctx, d.x, d.y, d.w ?? 50, d.h ?? 70, eng.time, true);

    // player or death burst
    if (!eng.player.dead) {
      drawPlayer(ctx, eng.player, eng.time, eng.gravity);
    }

    // particles
    particlesRef.current.draw(ctx);

    // level custom over-draw
    eng.level.drawOver?.(eng);

    ctx.restore();
    void frameDt;
  };

  // ---------- touch handlers ----------
  const bindTouch = (key: 'left' | 'right' | 'jump') => ({
    onTouchStart: (e: React.TouchEvent) => {
      e.preventDefault();
      touchRef.current[key] = true;
      if (key === 'jump') inputRef.current.jumpPressed = true;
      audio.resume();
    },
    onTouchEnd: (e: React.TouchEvent) => {
      e.preventDefault();
      touchRef.current[key] = false;
    },
  });

  const unlockedCount = unlockAll ? LEVEL_BUILDERS.length : progress.unlocked;

  // ============================================================
  // RENDER: MENU
  // ============================================================
  if (screen === 'menu') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#1c1a24] text-[#f5f0e8] p-4">
        <div className="max-w-2xl w-full">
          <h1 className="text-5xl md:text-6xl font-black text-center mb-2 tracking-tight">
            <span className="text-[#e3b341]">TROLL</span> RUNNER
          </h1>
          <p className="text-center text-[#f5f0e8]/60 mb-8 italic">
            The level is lying to you. It gets worse.
          </p>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
            {LEVEL_BUILDERS.map((_, i) => {
              const locked = i >= unlockedCount;
              return (
                <button
                  key={i}
                  disabled={locked}
                  onClick={() => { audio.play('click'); startLevel(i); }}
                  className={`aspect-square rounded-xl flex flex-col items-center justify-center border-2 transition-all duration-150 ${
                    locked
                      ? 'border-white/5 bg-white/[0.02] text-white/20 cursor-not-allowed'
                      : 'border-[#e3b341]/30 bg-[#e3b341]/10 hover:bg-[#e3b341]/25 hover:border-[#e3b341]/70 hover:scale-105 active:scale-95 text-[#f5f0e8]'
                  }`}
                >
                  <span className="text-2xl font-black">{locked ? '🔒' : i + 1}</span>
                  <span className="text-[10px] text-center px-1 leading-tight opacity-70">
                    {locked ? 'Locked' : LEVEL_BUILDERS[i]().name}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={unlockAll}
                onChange={(e) => setUnlockAll(e.target.checked)}
                className="w-4 h-4 accent-[#e3b341]"
              />
              <span className="text-white/60">Unlock all for testing</span>
            </label>
            <button
              onClick={() => { const m = !muted; setMuted(m); audio.setMuted(m); }}
              className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
            >
              {muted ? '🔇 Sound Off' : '🔊 Sound On'}
            </button>
          </div>

          <div className="mt-6 text-center text-white/40 text-xs">
            {progress.totalDeaths > 0 && <p>Total deaths so far: <span className="text-[#e05c4a] font-bold">{progress.totalDeaths}</span></p>}
            <p className="mt-1">Arrow keys / WASD to move · Space to jump · R to restart · Touch controls on mobile</p>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================
  // RENDER: LEVEL CLEAR
  // ============================================================
  if (screen === 'clear') {
    const isLast = clearStats.level === LEVEL_BUILDERS.length - 1;
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#1c1a24] text-[#f5f0e8] p-4">
        <div className="text-center max-w-md">
          <div className="text-6xl mb-4">{isLast ? '👑' : '✓'}</div>
          <h2 className="text-3xl font-black mb-1 text-[#e3b341]">
            {isLast ? 'YOU CONQUERED THE GAUNTLET!' : `Level ${clearStats.level + 1} Clear!`}
          </h2>
          <p className="text-white/60 mb-6">{LEVEL_BUILDERS[clearStats.level]().name}</p>

          <div className="grid grid-cols-2 gap-4 mb-8">
            <div className="bg-white/5 rounded-xl p-4 border border-white/10">
              <div className="text-2xl font-black text-[#e3b341]">{clearStats.time.toFixed(1)}s</div>
              <div className="text-xs text-white/50 mt-1">Time</div>
            </div>
            <div className="bg-white/5 rounded-xl p-4 border border-white/10">
              <div className="text-2xl font-black text-[#e05c4a]">{clearStats.deaths}</div>
              <div className="text-xs text-white/50 mt-1">Deaths</div>
            </div>
          </div>

          <div className="flex gap-3 justify-center">
            {!isLast && (
              <button
                onClick={() => { audio.play('click'); startLevel(clearStats.level + 1); }}
                className="px-6 py-3 rounded-xl bg-[#e3b341] text-[#1c1a24] font-bold hover:bg-[#f0c45a] transition-colors"
              >
                Next Level →
              </button>
            )}
            <button
              onClick={() => { audio.play('click'); setScreen('menu'); }}
              className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 font-bold transition-colors"
            >
              {isLast ? 'Level Select' : 'Level Select'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================
  // RENDER: PLAYING
  // ============================================================
  return (
    <div ref={containerRef} className="min-h-screen w-full flex flex-col items-center justify-center bg-[#121017] relative select-none">
      {/* HUD */}
      <div className="absolute top-0 left-0 right-0 z-20 flex items-start justify-between p-3 md:p-4 pointer-events-none">
        <div className="bg-black/40 backdrop-blur rounded-lg px-3 py-2 border border-white/10">
          <div className="text-[10px] uppercase tracking-widest text-white/40">Level {currentLevel + 1}</div>
          <div className="font-bold text-sm text-[#e3b341]">{LEVEL_BUILDERS[currentLevel]().name}</div>
          <div className="text-[11px] text-white/50 italic mt-0.5">{LEVEL_BUILDERS[currentLevel]().hint}</div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex gap-2">
            <div className="bg-black/40 backdrop-blur rounded-lg px-3 py-2 border border-white/10 text-center min-w-[72px]">
              <div className="text-[10px] uppercase tracking-widest text-white/40">Time</div>
              <div className="font-bold text-sm tabular-nums">{hudTimer.toFixed(1)}s</div>
            </div>
            <div className="bg-black/40 backdrop-blur rounded-lg px-3 py-2 border border-white/10 text-center min-w-[72px]">
              <div className="text-[10px] uppercase tracking-widest text-white/40">Deaths</div>
              <div className="font-bold text-sm text-[#e05c4a] tabular-nums">{hudDeaths}</div>
            </div>
            <button
              onClick={() => { const m = !muted; setMuted(m); audio.setMuted(m); }}
              className="bg-black/40 backdrop-blur rounded-lg px-3 border border-white/10 text-lg hover:bg-white/10 transition-colors"
            >
              {muted ? '🔇' : '🔊'}
            </button>
            <button
              onClick={() => { audio.play('click'); setScreen('menu'); }}
              className="bg-black/40 backdrop-blur rounded-lg px-3 border border-white/10 text-sm hover:bg-white/10 transition-colors"
            >
              ✕
            </button>
          </div>
          <div className="bg-black/40 backdrop-blur rounded-lg px-3 py-1 border border-white/10 text-[10px] text-white/40">
            R = restart
          </div>
        </div>
      </div>

      {/* Canvas with aspect-ratio letterboxing */}
      <div className="w-full h-full flex items-center justify-center p-1">
        <div
          className="relative"
          style={{ aspectRatio: `${GAME_W} / ${GAME_H}`, maxWidth: 'min(100vw, calc(100vh * 960 / 540))', width: '100%' }}
        >
          <canvas
            ref={canvasRef}
            className="w-full h-full rounded-lg border border-white/10 shadow-2xl shadow-black/50"
            style={{ imageRendering: 'auto' }}
          />
          {/* touch controls overlay */}
          {(isTouch.current || typeof window !== 'undefined' && window.innerWidth < 768) && (
            <>
              <div className="absolute bottom-3 left-3 flex gap-2 z-30">
                <button
                  {...bindTouch('left')}
                  className="w-16 h-16 rounded-full bg-white/10 backdrop-blur border border-white/20 active:bg-white/25 flex items-center justify-center text-2xl text-white/80"
                >
                  ◀
                </button>
                <button
                  {...bindTouch('right')}
                  className="w-16 h-16 rounded-full bg-white/10 backdrop-blur border border-white/20 active:bg-white/25 flex items-center justify-center text-2xl text-white/80"
                >
                  ▶
                </button>
              </div>
              <button
                {...bindTouch('jump')}
                className="absolute bottom-3 right-3 w-20 h-20 rounded-full bg-[#e3b341]/25 backdrop-blur border border-[#e3b341]/50 active:bg-[#e3b341]/45 flex items-center justify-center text-sm font-black text-[#e3b341] z-30"
              >
                JUMP
              </button>
            </>
          )}
        </div>
      </div>

      <p className="absolute bottom-1 text-[10px] text-white/20 pointer-events-none">
        every level is beatable. trust nothing.
      </p>
      <span className="hidden">{deaths}{elapsed}</span>
    </div>
  );
}
