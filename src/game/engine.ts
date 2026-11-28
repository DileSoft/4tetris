import {
  ALL_TYPES,
  COLS,
  ROWS,
  indexOfType,
  shapeCells,
  spawnX,
  type PieceType,
} from './pieces';

export type Dir = 'up' | 'right' | 'down' | 'left';
export type Status = 'ready' | 'playing' | 'paused' | 'won' | 'lost';

export const DIRS: Dir[] = ['up', 'right', 'down', 'left'];

export interface PieceState {
  type: PieceType;
  rot: number;
  x: number;
  y: number;
  restTimer: number;
}

export interface WellState {
  dir: Dir;
  grid: Uint8Array;
  piece: PieceState | null;
  /** Each well draws from its own bag, so the four pieces differ. */
  queue: PieceType[];
  overflow: boolean;
  secured: boolean;
  /** Lines banked toward the next 10 (restore) or toward the goal. */
  progress: number;
  totalLines: number;
  restores: number;
  overflowedAt: number;
  /** 1 -> 0 line-clear flash. */
  flash: number;
  /** 1 -> 0 restored-well flash. */
  restoreFlash: number;
}

export type GameEvent =
  | {
      type:
        | 'move'
        | 'rotate'
        | 'lock'
        | 'harddrop'
        | 'overflow'
        | 'restore'
        | 'secure'
        | 'start'
        | 'won'
        | 'lost';
    }
  | { type: 'clear'; count: number };

export interface WellView {
  dir: Dir;
  progress: number;
  secured: boolean;
  overflow: boolean;
  totalLines: number;
  restores: number;
  next: PieceType | null;
}

export interface GameView {
  status: Status;
  score: number;
  lines: number;
  level: number;
  best: number;
  secured: number;
  wells: WellView[];
}

const LOCK_DELAY = 460;
const SOFT_LOCK_DELAY = 120;
const BEST_KEY = '4tetris.best';

const KICKS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [-2, 0],
  [2, 0],
  [0, -1],
  [-1, -1],
  [1, -1],
  [0, 1],
];

function makeWell(dir: Dir): WellState {
  return {
    dir,
    grid: new Uint8Array(COLS * ROWS),
    piece: null,
    queue: [],
    overflow: false,
    secured: false,
    progress: 0,
    totalLines: 0,
    restores: 0,
    overflowedAt: 0,
    flash: 0,
    restoreFlash: 0,
  };
}

function makeBag(): PieceType[] {
  const bag = [...ALL_TYPES];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}

function loadBest(): number {
  try {
    const raw = Number(localStorage.getItem(BEST_KEY) ?? 0);
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch {
    return 0;
  }
}

export class Game {
  wells: WellState[] = [];
  status: Status = 'ready';
  score = 0;
  lines = 0;
  level = 1;
  best = 0;
  softDrop = false;
  shake = 0;
  time = 0;
  events: GameEvent[] = [];

  private dropAccum = 0;

  constructor() {
    this.best = loadBest();
    this.reset();
  }

  reset(): void {
    this.wells = DIRS.map(makeWell);
    for (const well of this.wells) this.fillQueue(well);
    this.status = 'ready';
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.dropAccum = 0;
    this.softDrop = false;
    this.shake = 0;
    this.time = 0;
    this.events = [];
  }

  startNew(): void {
    this.reset();
    this.status = 'playing';
    this.emit({ type: 'start' });
    this.ensurePieces();
  }

  pause(): void {
    if (this.status === 'playing') this.status = 'paused';
  }

  resume(): void {
    if (this.status === 'paused') this.status = 'playing';
  }

  togglePause(): void {
    if (this.status === 'playing') this.status = 'paused';
    else if (this.status === 'paused') this.status = 'playing';
  }

  setSoftDrop(value: boolean): void {
    this.softDrop = value;
  }

  move(dx: -1 | 1): void {
    if (this.status !== 'playing') return;
    let moved = false;
    for (const well of this.wells) {
      const piece = well.piece;
      if (!piece) continue;
      if (this.fits(well, piece.type, piece.rot, piece.x + dx, piece.y)) {
        piece.x += dx;
        piece.restTimer = 0;
        moved = true;
      }
    }
    if (moved) this.emit({ type: 'move' });
  }

  rotate(dir: 1 | -1): void {
    if (this.status !== 'playing') return;
    let rotated = false;
    for (const well of this.wells) {
      const piece = well.piece;
      if (!piece) continue;
      const nextRot = (piece.rot + dir + 4) % 4;
      for (const [kickX, kickY] of KICKS) {
        if (this.fits(well, piece.type, nextRot, piece.x + kickX, piece.y + kickY)) {
          piece.rot = nextRot;
          piece.x += kickX;
          piece.y += kickY;
          piece.restTimer = 0;
          rotated = true;
          break;
        }
      }
    }
    if (rotated) this.emit({ type: 'rotate' });
  }

  hardDrop(): void {
    if (this.status !== 'playing') return;
    let dropped = false;
    for (const well of this.wells) {
      const piece = well.piece;
      if (!piece) continue;
      let distance = 0;
      while (this.fits(well, piece.type, piece.rot, piece.x, piece.y + distance + 1)) {
        distance += 1;
      }
      piece.y += distance;
      this.score += distance * 2;
      dropped = true;
      this.lockWell(well, true);
    }
    if (dropped) {
      this.shake = Math.max(this.shake, 0.5);
      this.emit({ type: 'harddrop' });
    }
    this.ensurePieces();
  }

  ghostY(well: WellState): number {
    const piece = well.piece;
    if (!piece) return 0;
    let distance = 0;
    while (this.fits(well, piece.type, piece.rot, piece.x, piece.y + distance + 1)) {
      distance += 1;
    }
    return piece.y + distance;
  }

  update(rawDt: number): void {
    const dt = Math.max(0, Math.min(rawDt, 120));

    for (const well of this.wells) {
      if (well.flash > 0) well.flash = Math.max(0, well.flash - dt / 420);
      if (well.restoreFlash > 0) well.restoreFlash = Math.max(0, well.restoreFlash - dt / 900);
    }
    this.shake = Math.max(0, this.shake - dt / 300);

    if (this.status !== 'playing') return;
    this.time += dt;

    const interval = this.softDrop ? Math.min(50, this.gravityMs()) : this.gravityMs();
    this.dropAccum += dt;
    let steps = 0;
    while (this.dropAccum >= interval && steps < 24) {
      this.dropAccum -= interval;
      steps += 1;
      for (const well of this.wells) {
        const piece = well.piece;
        if (!piece) continue;
        if (this.fits(well, piece.type, piece.rot, piece.x, piece.y + 1)) {
          piece.y += 1;
          if (this.softDrop) this.score += 1;
        }
      }
    }
    if (steps >= 24) this.dropAccum = 0;

    const lockDelay = this.softDrop ? SOFT_LOCK_DELAY : LOCK_DELAY;
    for (const well of this.wells) {
      const piece = well.piece;
      if (!piece) continue;
      if (this.fits(well, piece.type, piece.rot, piece.x, piece.y + 1)) {
        piece.restTimer = 0;
      } else {
        piece.restTimer += dt;
        if (piece.restTimer >= lockDelay) this.lockWell(well);
      }
    }

    this.ensurePieces();
  }

  getView(): GameView {
    return {
      status: this.status,
      score: this.score,
      lines: this.lines,
      level: this.level,
      best: Math.max(this.best, this.score),
      secured: this.wells.filter((well) => well.secured).length,
      wells: this.wells.map((well) => ({
        dir: well.dir,
        progress: Math.min(10, well.progress),
        secured: well.secured,
        overflow: well.overflow,
        totalLines: well.totalLines,
        restores: well.restores,
        next: well.queue[0] ?? null,
      })),
    };
  }

  private gravityMs(): number {
    return Math.max(70, 820 * Math.pow(0.85, this.level - 1));
  }

  private fillQueue(well: WellState): void {
    while (well.queue.length < 6) well.queue.push(...makeBag());
  }

  private pullType(well: WellState): PieceType {
    this.fillQueue(well);
    const type = well.queue.shift()!;
    this.fillQueue(well);
    return type;
  }

  /** Every well plays independently: an empty alive well gets a piece at once. */
  private ensurePieces(): void {
    if (this.status !== 'playing') return;
    for (const well of this.wells) {
      if (well.piece || well.overflow) continue;
      this.spawnInWell(well);
      if (this.status !== 'playing') return;
    }
    this.checkEnd();
  }

  private spawnInWell(well: WellState): void {
    const type = this.pullType(well);
    const x = spawnX(type);
    if (this.fits(well, type, 0, x, 0)) {
      well.piece = { type, rot: 0, x, y: 0, restTimer: 0 };
    } else {
      well.piece = null;
      well.overflow = true;
      well.overflowedAt = this.time;
      this.shake = Math.max(this.shake, 1);
      this.emit({ type: 'overflow' });
    }
  }

  private fits(
    well: WellState,
    type: PieceType,
    rot: number,
    x: number,
    y: number,
  ): boolean {
    for (const cell of shapeCells(type, rot)) {
      const gx = x + cell.x;
      const gy = y + cell.y;
      if (gx < 0 || gx >= COLS || gy >= ROWS) return false;
      if (gy < 0) continue;
      if (well.grid[gy * COLS + gx]) return false;
    }
    return true;
  }

  private lockWell(well: WellState, silent = false): void {
    const piece = well.piece;
    if (!piece) return;
    well.piece = null;

    let topOut = false;
    for (const cell of shapeCells(piece.type, piece.rot)) {
      const gx = piece.x + cell.x;
      const gy = piece.y + cell.y;
      if (gy < 0) {
        topOut = true;
        continue;
      }
      if (gx >= 0 && gx < COLS && gy < ROWS) {
        well.grid[gy * COLS + gx] = indexOfType(piece.type);
      }
    }

    if (topOut) {
      well.overflow = true;
      well.overflowedAt = this.time;
      this.shake = Math.max(this.shake, 1);
      this.emit({ type: 'overflow' });
      this.checkEnd();
      return;
    }

    this.score += 8;
    const cleared = this.clearRows(well);

    if (cleared > 0) {
      well.flash = 1;
      well.totalLines += cleared;
      this.lines += cleared;
      this.level = 1 + Math.floor(this.lines / 10);
      const table = [0, 100, 300, 500, 800];
      this.score += (table[cleared] ?? 800) * this.level;
      this.shake = Math.max(this.shake, Math.min(0.8, 0.3 + cleared * 0.12));
      well.progress += cleared;
      this.emit({ type: 'clear', count: cleared });
      this.applyProgress(well);
    } else if (!silent) {
      this.emit({ type: 'lock' });
    }

    this.checkEnd();
  }

  private clearRows(well: WellState): number {
    const kept: number[] = [];
    for (let row = 0; row < ROWS; row++) {
      let full = true;
      for (let col = 0; col < COLS; col++) {
        if (!well.grid[row * COLS + col]) {
          full = false;
          break;
        }
      }
      if (!full) kept.push(row);
    }

    const cleared = ROWS - kept.length;
    if (cleared === 0) return 0;

    const next = new Uint8Array(COLS * ROWS);
    kept.forEach((row, index) => {
      const dest = cleared + index;
      next.set(well.grid.subarray(row * COLS, (row + 1) * COLS), dest * COLS);
    });
    well.grid = next;
    return cleared;
  }

  private applyProgress(well: WellState): void {
    let guard = 0;
    while (well.progress >= 10 && guard < 6) {
      guard += 1;
      const dead = this.oldestOverflowed(well);
      if (dead) {
        well.progress -= 10;
        this.restoreWell(dead);
      } else if (!well.secured) {
        well.progress -= 10;
        well.secured = true;
        this.emit({ type: 'secure' });
      } else {
        well.progress = 10;
        break;
      }
    }
    if (well.progress > 10) well.progress = 10;
  }

  private oldestOverflowed(exclude: WellState): WellState | null {
    let best: WellState | null = null;
    for (const well of this.wells) {
      if (well === exclude || !well.overflow) continue;
      if (!best || well.overflowedAt < best.overflowedAt) best = well;
    }
    return best;
  }

  private restoreWell(well: WellState): void {
    well.grid.fill(0);
    well.piece = null;
    well.overflow = false;
    well.progress = 0;
    well.restoreFlash = 1;
    well.restores += 1;
    this.fillQueue(well);
    this.shake = Math.max(this.shake, 0.7);
    this.emit({ type: 'restore' });
  }

  private checkEnd(): void {
    if (this.status !== 'playing') return;
    if (this.wells.every((well) => well.secured)) {
      this.finish('won');
      return;
    }
    if (this.wells.every((well) => well.overflow)) {
      this.finish('lost');
    }
  }

  private finish(status: 'won' | 'lost'): void {
    if (this.status !== 'playing') return;
    this.status = status;
    if (this.score > this.best) {
      this.best = this.score;
      try {
        localStorage.setItem(BEST_KEY, String(this.best));
      } catch {
        /* ignore storage errors */
      }
    }
    this.emit({ type: status });
  }

  private emit(event: GameEvent): void {
    if (this.events.length > 48) this.events.shift();
    this.events.push(event);
  }
}
