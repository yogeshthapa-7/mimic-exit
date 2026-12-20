// Core shared types for the game engine
export type Vec = { x: number; y: number };

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type SolidKind = 'normal' | 'ice' | 'crumble' | 'spring' | 'fake';

export interface Solid extends Rect {
  kind: SolidKind;
  // current runtime offset (platforms can move)
  dx?: number;
  dy?: number;
}

export type HazardKind = 'spike' | 'spike_down' | 'spike_left' | 'spike_right' | 'saw' | 'chaser';

export interface Hazard {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: HazardKind;
  active?: boolean;
}

export interface Trigger {
  x: number;
  y: number;
  w: number;
  h: number;
  kind:
    | 'gravity_gate'
    | 'invert_gate'
    | 'collapse_floor'
    | 'shifting_floor'
    | 'shrink_start'
    | 'release_spikes'
    | 'level_end'
    | 'door_leap';
  once?: boolean;
}

export interface LevelDef {
  name: string;
  hint: string;
  // initial player spawn
  spawn: Vec;
  // exit door
  door: { x: number; y: number; w?: number; h?: number };
  // gravity direction
  gravity: 1 | -1;
  platforms: Solid[];
  hazards: Hazard[];
  triggers: Trigger[];
  // Custom per-level update hook
  update?: (g: GameCtx, dt: number) => void;
  // Custom per-level draw overlay hook (draw behind entities)
  drawUnder?: (g: GameCtx) => void;
  // Custom per-level draw overlay hook (draw above entities)
  drawOver?: (g: GameCtx) => void;
}

export interface GameCtx {
  // full mutable game state for hooks
  W: number;
  H: number;
  time: number;
  dt: number;
  ctx: CanvasRenderingContext2D;
  player: PlayerState;
  level: LevelDef;
  levelIndex: number;
  solids: Solid[];
  hazards: Hazard[];
  triggers: Trigger[];
  gravity: 1 | -1;
  invertControls: boolean;
  invertTimer: number;
  // current shrink factor 1 = full width, <1 shrinking
  shrink: number;
  // helpers
  spawnParticles: (x: number, y: number, n: number, color: string, spread?: number, life?: number) => void;
  shake: (amount: number) => void;
  play: (name: SfxName) => void;
  die: () => void;
  // dynamic additions
  addSolid: (s: Solid) => void;
  addHazard: (h: Hazard) => void;
  removeSolid: (s: Solid) => void;
  removeHazard: (h: Hazard) => void;
  st: <T>(key: string, dflt: T) => T;
  setSt: (key: string, v: unknown) => void;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  onGround: boolean;
  facing: 1 | -1;
  squash: number; // 1 = normal, <1 stretched, >1 squashed
  dead: boolean;
  deadTimer: number;
  runPhase: number;
  scarf: Vec[];
  gravityDir: 1 | -1;
  coyote: number;
  jumpBuffer: number;
  holdingJump: boolean;
  jumpTime: number;
}

export type SfxName =
  | 'jump'
  | 'land'
  | 'death'
  | 'clear'
  | 'click'
  | 'trap'
  | 'bounce'
  | 'gate'
  | 'unlock'
  | 'saw'
  | 'crumble';

export interface InputState {
  left: boolean;
  right: boolean;
  jump: boolean;
  jumpPressed: boolean; // edge triggered this frame
}

export const GAME_W = 960;
export const GAME_H = 540;
export const TILE = 40;

export const PHYS = {
  accel: 2600,
  airAccel: 1800,
  maxSpeed: 340,
  friction: 2400,
  iceFriction: 300,
  gravity: 2100,
  maxFall: 900,
  jumpVel: -640,
  jumpCut: 0.45,
  coyoteTime: 0.1,
  jumpBufferTime: 0.1,
  springVel: -1080,
};

export const PLAYER_W = 30;
export const PLAYER_H = 44;

export const COLORS = {
  bg: '#1c1a24',
  bg2: '#232030',
  grid: 'rgba(255,255,255,0.03)',
  dust: 'rgba(255,255,255,0.12)',
  platform: '#c96f4a',
  platformDark: '#a05436',
  platformTop: '#e8956b',
  ice: '#9ecfdd',
  iceDark: '#6fa8b8',
  spring: '#e3b341',
  springDark: '#c1912c',
  crumble: '#8a6f5c',
  crumbleDark: '#6b5344',
  ghost: '#7ec8a9',
  ghostDark: '#5aa385',
  spike: '#e8e4da',
  saw: '#d9d4c8',
  accent: '#e3b341',
  door: '#e3b341',
  danger: '#e05c4a',
  player: '#2a2536',
  playerEye: '#ffd166',
  scarf: '#e05c4a',
  text: '#f5f0e8',
  muted: 'rgba(245,240,232,0.6)',
};

// Shared helpers
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
