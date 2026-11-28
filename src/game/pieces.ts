export type PieceType = 'I' | 'J' | 'L' | 'O' | 'S' | 'T' | 'Z';

export const ALL_TYPES: PieceType[] = ['I', 'J', 'L', 'O', 'S', 'T', 'Z'];

export const COLS = 10;
export const ROWS = 20;

export interface ColorSet {
  base: string;
  hi: string;
  lo: string;
  glow: string;
}

export const COLORS: Record<PieceType, ColorSet> = {
  I: { base: '#2fd8f6', hi: '#b6f6ff', lo: '#0b7e9c', glow: '#2fd8f6' },
  J: { base: '#5478ff', hi: '#c2d2ff', lo: '#2644b8', glow: '#5478ff' },
  L: { base: '#ffa03d', hi: '#ffd9b0', lo: '#b95f0f', glow: '#ffa03d' },
  O: { base: '#ffd94a', hi: '#fff5b5', lo: '#b9990a', glow: '#ffd94a' },
  S: { base: '#45e08a', hi: '#b7ffd8', lo: '#128a4c', glow: '#45e08a' },
  T: { base: '#b96bff', hi: '#e8cfff', lo: '#7430c0', glow: '#b96bff' },
  Z: { base: '#ff4d70', hi: '#ffc0cd', lo: '#a81a37', glow: '#ff4d70' },
};


export const SHAPES: Record<PieceType, number[][]> = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
};

const INDEX_TYPE: PieceType[] = ['I', 'J', 'L', 'O', 'S', 'T', 'Z'];
const TYPE_INDEX: Record<PieceType, number> = {
  I: 1,
  J: 2,
  L: 3,
  O: 4,
  S: 5,
  T: 6,
  Z: 7,
};

export function indexOfType(type: PieceType): number {
  return TYPE_INDEX[type];
}

export function typeFromIndex(value: number): PieceType | null {
  return value >= 1 && value <= INDEX_TYPE.length ? INDEX_TYPE[value - 1] : null;
}

function rotateCW(matrix: number[][]): number[][] {
  const n = matrix.length;
  const out: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      out[r][c] = matrix[n - 1 - c][r];
    }
  }
  return out;
}

export const ROTATIONS: Record<PieceType, number[][][]> = (() => {
  const res = {} as Record<PieceType, number[][][]>;
  for (const type of ALL_TYPES) {
    const rotations: number[][][] = [SHAPES[type]];
    for (let i = 1; i < 4; i++) {
      rotations.push(rotateCW(rotations[i - 1]));
    }
    res[type] = rotations;
  }
  return res;
})();

export interface CellPos {
  x: number;
  y: number;
}

const CELL_CACHE: Record<string, CellPos[]> = {};

export function shapeCells(type: PieceType, rotation: number): CellPos[] {
  const rot = ((rotation % 4) + 4) % 4;
  const key = `${type}:${rot}`;
  const cached = CELL_CACHE[key];
  if (cached) return cached;

  const matrix = ROTATIONS[type][rot];
  const cells: CellPos[] = [];
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix[r].length; c++) {
      if (matrix[r][c]) cells.push({ x: c, y: r });
    }
  }
  CELL_CACHE[key] = cells;
  return cells;
}

export function spawnX(type: PieceType): number {
  return type === 'O' ? 4 : 3;
}
