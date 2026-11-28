import {
  COLORS,
  COLS,
  ROWS,
  shapeCells,
  typeFromIndex,
  type PieceType,
} from './pieces';
import type { Dir, Game, WellState } from './engine';

const ACCENTS: Record<Dir, string> = {
  up: '#8b7bff',
  right: '#38d9f9',
  down: '#53e08b',
  left: '#ffb454',
};

function hexA(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function rr(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function applyWellTransform(ctx: CanvasRenderingContext2D, dir: Dir, cell: number): void {
  switch (dir) {
    case 'up':
      ctx.translate(30 * cell, 20 * cell);
      ctx.rotate(Math.PI);
      break;
    case 'right':
      ctx.translate(30 * cell, 30 * cell);
      ctx.rotate(-Math.PI / 2);
      break;
    case 'down':
      ctx.translate(20 * cell, 30 * cell);
      break;
    case 'left':
      ctx.translate(20 * cell, 20 * cell);
      ctx.rotate(Math.PI / 2);
      break;
  }
}

function drawBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  type: PieceType,
  glow = false,
): void {
  const color = COLORS[type];
  const pad = Math.max(0.6, size * 0.06);
  const w = size - pad * 2;
  const bx = x + pad;
  const by = y + pad;
  const radius = Math.max(1.5, size * 0.2);

  ctx.save();
  if (glow) {
    ctx.shadowColor = color.glow;
    ctx.shadowBlur = size * 0.85;
  }
  rr(ctx, bx, by, w, w, radius);
  ctx.fillStyle = color.base;
  ctx.fill();
  ctx.restore();

  rr(ctx, bx + 0.7, by + 0.7, w - 1.4, w - 1.4, Math.max(1, radius - 0.7));
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.lineWidth = Math.max(0.8, size * 0.05);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  rr(ctx, bx + w * 0.2, by + w * 0.15, w * 0.6, w * 0.18, w * 0.09);
  ctx.fill();

  ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
  rr(ctx, bx + w * 0.2, by + w * 0.7, w * 0.6, w * 0.13, w * 0.065);
  ctx.fill();
}

function drawGhost(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  type: PieceType,
): void {
  const color = COLORS[type];
  const pad = Math.max(1, size * 0.11);
  const w = size - pad * 2;
  rr(ctx, x + pad, y + pad, w, w, Math.max(1.5, size * 0.18));
  ctx.strokeStyle = hexA(color.base, 0.45);
  ctx.lineWidth = Math.max(1, size * 0.055);
  ctx.setLineDash([Math.max(2, size * 0.16), Math.max(2, size * 0.16)]);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawWell(
  ctx: CanvasRenderingContext2D,
  well: WellState,
  game: Game,
  cell: number,
): void {
  const w = COLS * cell;
  const h = ROWS * cell;
  const accent = ACCENTS[well.dir];

  const tint = ctx.createLinearGradient(0, 0, 0, h);
  tint.addColorStop(0, 'rgba(255,255,255,0)');
  tint.addColorStop(1, hexA(accent, 0.09));
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(160, 180, 255, 0.055)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let col = 1; col < COLS; col++) {
    ctx.moveTo(col * cell, 0);
    ctx.lineTo(col * cell, h);
  }
  for (let row = 1; row < ROWS; row++) {
    ctx.moveTo(0, row * cell);
    ctx.lineTo(w, row * cell);
  }
  ctx.stroke();

  const inset = Math.max(1.5, cell * 0.12);
  const frameRadius = Math.max(3, cell * 0.6);
  rr(ctx, inset, inset, w - inset * 2, h - inset * 2, frameRadius);
  ctx.strokeStyle = well.overflow
    ? 'rgba(255, 80, 110, 0.55)'
    : well.secured
      ? 'rgba(255, 209, 92, 0.5)'
      : hexA(accent, 0.16);
  ctx.lineWidth = 1.2;
  ctx.stroke();

  if (well.secured) {
    ctx.save();
    ctx.shadowColor = 'rgba(255, 209, 92, 0.75)';
    ctx.shadowBlur = cell * 0.9;
    rr(ctx, inset, inset, w - inset * 2, h - inset * 2, frameRadius);
    ctx.strokeStyle = 'rgba(255, 209, 92, 0.35)';
    ctx.stroke();
    ctx.restore();
  }

  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const value = well.grid[row * COLS + col];
      if (!value) continue;
      const type = typeFromIndex(value);
      if (type) drawBlock(ctx, col * cell, row * cell, cell, type);
    }
  }

  const piece = well.piece;
  if (piece) {
    const cells = shapeCells(piece.type, piece.rot);
    const ghostRow = game.ghostY(well);
    if (ghostRow > piece.y) {
      for (const cellPos of cells) {
        drawGhost(
          ctx,
          (piece.x + cellPos.x) * cell,
          (ghostRow + cellPos.y) * cell,
          cell,
          piece.type,
        );
      }
    }
    for (const cellPos of cells) {
      drawBlock(
        ctx,
        (piece.x + cellPos.x) * cell,
        (piece.y + cellPos.y) * cell,
        cell,
        piece.type,
        true,
      );
    }
  }

  if (well.overflow) {
    ctx.fillStyle = 'rgba(255, 40, 80, 0.09)';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255, 80, 110, 0.12)';
    ctx.lineWidth = Math.max(2, cell * 0.5);
    for (let d = -h; d < w + h; d += cell * 2.6) {
      ctx.beginPath();
      ctx.moveTo(d, 0);
      ctx.lineTo(d + h, h);
      ctx.stroke();
    }
    ctx.restore();
  }

  const barHeight = Math.max(2, cell * 0.2);
  const barX = cell * 0.7;
  const barW = w - cell * 1.4;
  const barY = h - cell * 0.5 - barHeight;
  rr(ctx, barX, barY, barW, barHeight, barHeight / 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.fill();
  const fraction = Math.min(1, well.progress / 10);
  if (fraction > 0) {
    rr(ctx, barX, barY, Math.max(barHeight, barW * fraction), barHeight, barHeight / 2);
    ctx.fillStyle = well.secured ? '#ffd15c' : accent;
    ctx.fill();
  }

  if (well.flash > 0) {
    ctx.fillStyle = `rgba(255, 255, 255, ${well.flash * 0.17})`;
    ctx.fillRect(0, 0, w, h);
  }

  if (well.restoreFlash > 0) {
    ctx.fillStyle = `rgba(255, 226, 150, ${well.restoreFlash * 0.3})`;
    ctx.fillRect(0, 0, w, h);
  }
}

function plusPath(ctx: CanvasRenderingContext2D, size: number): void {
  const cell = size / 50;
  const points: Array<[number, number]> = [
    [20, 0],
    [30, 0],
    [30, 20],
    [50, 20],
    [50, 30],
    [30, 30],
    [30, 50],
    [20, 50],
    [20, 30],
    [0, 30],
    [0, 20],
    [20, 20],
  ];
  const radius = cell * 0.7;
  ctx.beginPath();
  for (let i = 0; i < points.length; i++) {
    const prev = points[(i - 1 + points.length) % points.length];
    const cur = points[i];
    const next = points[(i + 1) % points.length];
    const px = prev[0] * cell;
    const py = prev[1] * cell;
    const cx = cur[0] * cell;
    const cy = cur[1] * cell;
    const nx = next[0] * cell;
    const ny = next[1] * cell;

    const v1x = px - cx;
    const v1y = py - cy;
    const v2x = nx - cx;
    const v2y = ny - cy;
    const l1 = Math.hypot(v1x, v1y) || 1;
    const l2 = Math.hypot(v2x, v2y) || 1;
    const r1 = Math.min(radius, l1 / 2);
    const r2 = Math.min(radius, l2 / 2);
    const ax = cx + (v1x / l1) * r1;
    const ay = cy + (v1y / l1) * r1;
    const bx = cx + (v2x / l2) * r2;
    const by = cy + (v2y / l2) * r2;

    if (i === 0) ctx.moveTo(ax, ay);
    else ctx.lineTo(ax, ay);
    ctx.quadraticCurveTo(cx, cy, bx, by);
  }
  ctx.closePath();
}

function drawConsole(ctx: CanvasRenderingContext2D, size: number, cell: number): void {
  const gradient = ctx.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, '#8b7bff');
  gradient.addColorStop(0.5, '#5478ff');
  gradient.addColorStop(1, '#38d9f9');

  plusPath(ctx, size);
  ctx.save();
  ctx.shadowColor = 'rgba(96, 120, 255, 0.4)';
  ctx.shadowBlur = cell * 2.6;
  const fill = ctx.createRadialGradient(
    size / 2,
    size / 2,
    cell * 2,
    size / 2,
    size / 2,
    cell * 32,
  );
  fill.addColorStop(0, 'rgba(19, 26, 48, 0.98)');
  fill.addColorStop(0.55, 'rgba(10, 14, 28, 0.98)');
  fill.addColorStop(1, 'rgba(6, 9, 18, 0.98)');
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();

  plusPath(ctx, size);
  ctx.strokeStyle = gradient;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = Math.max(1.2, cell * 0.09);
  ctx.stroke();
  ctx.globalAlpha = 1;

  plusPath(ctx, size);
  ctx.strokeStyle = 'rgba(160, 180, 255, 0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawCornerBrackets(ctx: CanvasRenderingContext2D, size: number): void {
  const pad = size * 0.018;
  const len = size * 0.035;
  ctx.strokeStyle = 'rgba(126, 150, 255, 0.22)';
  ctx.lineWidth = 1.5;
  const corners: Array<[number, number, number, number]> = [
    [1, 1, 1, 1],
    [-1, 1, -1, 1],
    [1, -1, 1, -1],
    [-1, -1, -1, -1],
  ];
  for (const [sx, sy, dx, dy] of corners) {
    const x = sx > 0 ? pad : size - pad;
    const y = sy > 0 ? pad : size - pad;
    ctx.beginPath();
    ctx.moveTo(x + dx * len, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * len);
    ctx.stroke();
  }
}

function drawOverflowLabel(
  ctx: CanvasRenderingContext2D,
  dir: Dir,
  cell: number,
): void {
  let cx = 25 * cell;
  let cy = 25 * cell;
  if (dir === 'up') cy = 10 * cell;
  if (dir === 'down') cy = 40 * cell;
  if (dir === 'left') cx = 10 * cell;
  if (dir === 'right') cx = 40 * cell;

  const fontSize = Math.max(8, Math.min(cell * 0.8, 13));
  ctx.font = `700 ${fontSize}px Rajdhani, "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const text = 'ПЕРЕПОЛНЕН';
  const width = ctx.measureText(text).width + fontSize * 1.5;
  const height = fontSize * 1.9;

  rr(ctx, cx - width / 2, cy - height / 2, width, height, height / 2);
  ctx.fillStyle = 'rgba(28, 4, 12, 0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 86, 116, 0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#ff8ba0';
  ctx.fillText(text, cx, cy + 0.5);
}

function drawCenter(
  ctx: CanvasRenderingContext2D,
  game: Game,
  cell: number,
): void {
  const x0 = 20 * cell;
  const y0 = 20 * cell;
  const s = 10 * cell;
  const pad = s * 0.08;

  rr(ctx, x0 + pad, y0 + pad, s - pad * 2, s - pad * 2, s * 0.12);
  ctx.fillStyle = 'rgba(4, 7, 15, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(130, 155, 255, 0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const secured = game.wells.filter((well) => well.secured).length;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(150, 165, 210, 0.72)';
  ctx.font = `600 ${Math.max(8, s * 0.07)}px Rajdhani, "Segoe UI", system-ui, sans-serif`;
  ctx.fillText('ЗАЧЁТ', x0 + s / 2, y0 + s * 0.18);

  ctx.font = `700 ${Math.max(15, s * 0.22)}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillStyle = secured === 4 ? '#ffd15c' : '#e4e9ff';
  ctx.fillText(`${secured} / 4`, x0 + s / 2, y0 + s * 0.47);

  const dotY = y0 + s * 0.76;
  const gap = s * 0.075;
  const startX = x0 + s / 2 - gap * 1.5;
  game.wells.forEach((well, index) => {
    const cx = startX + index * gap;
    ctx.beginPath();
    ctx.arc(cx, dotY, Math.max(2, s * 0.022), 0, Math.PI * 2);
    ctx.fillStyle = well.secured
      ? '#ffd15c'
      : well.overflow
        ? '#ff5470'
        : 'rgba(255, 255, 255, 0.14)';
    if (well.secured) {
      ctx.save();
      ctx.shadowColor = '#ffd15c';
      ctx.shadowBlur = s * 0.07;
      ctx.fill();
      ctx.restore();
    } else {
      ctx.fill();
    }
  });
}

export function renderGame(
  ctx: CanvasRenderingContext2D,
  game: Game,
  size: number,
  dpr: number,
): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  if (size < 20) return;

  const cell = size / 50;

  if (game.shake > 0.001) {
    const amp = game.shake * cell * 0.3;
    ctx.translate((Math.random() * 2 - 1) * amp, (Math.random() * 2 - 1) * amp);
  }

  drawCornerBrackets(ctx, size);
  drawConsole(ctx, size, cell);

  for (const well of game.wells) {
    ctx.save();
    applyWellTransform(ctx, well.dir, cell);
    drawWell(ctx, well, game, cell);
    ctx.restore();
    if (well.overflow) drawOverflowLabel(ctx, well.dir, cell);
  }

  drawCenter(ctx, game, cell);
}
