import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Game, type Dir, type GameView, type Status } from './game/engine';
import { renderGame } from './game/render';
import { SoundFx } from './game/audio';
import { COLORS, shapeCells, type PieceType } from './game/pieces';

const NUMBER = new Intl.NumberFormat('ru-RU');

const WELL_META: Record<Dir, { arrow: string; name: string }> = {
  up: { arrow: '↑', name: 'Верхний' },
  right: { arrow: '→', name: 'Правый' },
  down: { arrow: '↓', name: 'Нижний' },
  left: { arrow: '←', name: 'Левый' },
};

const MUTE_KEY = '4tetris.muted';

function initialMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Game | null>(null);
  const soundRef = useRef<SoundFx | null>(null);
  const sizeRef = useRef(0);
  const dprRef = useRef(1);

  if (!gameRef.current) gameRef.current = new Game();
  if (!soundRef.current) soundRef.current = new SoundFx();

  const game = gameRef.current;

  const [view, setView] = useState<GameView>(() => game.getView());
  const [muted, setMuted] = useState<boolean>(initialMuted);

  const sync = useCallback(() => {
    setView(gameRef.current!.getView());
  }, []);

  const start = useCallback(() => {
    soundRef.current?.unlock();
    gameRef.current!.startNew();
    setView(gameRef.current!.getView());
  }, []);

  const togglePause = useCallback(() => {
    gameRef.current!.togglePause();
    setView(gameRef.current!.getView());
  }, []);

  const resume = useCallback(() => {
    gameRef.current!.resume();
    setView(gameRef.current!.getView());
  }, []);

  useEffect(() => {
    soundRef.current?.setMuted(muted);
    try {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [muted]);

  useEffect(() => {
    const field = fieldRef.current;
    const canvas = canvasRef.current;
    if (!field || !canvas) return;

    const resize = () => {
      const rect = field.getBoundingClientRect();
      const size = Math.max(0, Math.min(rect.width, rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (size <= 0) return;
      sizeRef.current = size;
      dprRef.current = dpr;
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(field);
    window.addEventListener('resize', resize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastSync = 0;

    const loop = (now: number) => {
      const current = gameRef.current!;
      const dt = now - last;
      last = now;
      current.update(dt);

      const soundFx = soundRef.current;
      while (current.events.length > 0) {
        const event = current.events.shift()!;
        soundFx?.play(event);
      }

      const canvas = canvasRef.current;
      const size = sizeRef.current;
      if (canvas && size > 0) {
        const ctx = canvas.getContext('2d');
        if (ctx) renderGame(ctx, current, size, dprRef.current);
      }

      if (now - lastSync > 90) {
        lastSync = now;
        setView(current.getView());
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const current = gameRef.current!;
      const target = event.target as HTMLElement | null;
      const onButton = target?.tagName === 'BUTTON';
      const key = event.key;

      if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) {
        event.preventDefault();
      }
      if (onButton && (key === ' ' || key === 'Enter')) return;

      switch (key) {
        case 'ArrowLeft':
          current.move(-1);
          break;
        case 'ArrowRight':
          current.move(1);
          break;
        case 'ArrowUp':
        case 'x':
        case 'X':
          if (!event.repeat) current.rotate(1);
          break;
        case 'z':
        case 'Z':
          if (!event.repeat) current.rotate(-1);
          break;
        case 'ArrowDown':
          current.setSoftDrop(true);
          break;
        case ' ':
          if (event.repeat) return;
          if (current.status === 'playing') current.hardDrop();
          else if (current.status === 'paused') current.resume();
          else current.startNew();
          break;
        case 'Enter':
          if (event.repeat) return;
          if (current.status === 'paused') current.resume();
          else if (current.status !== 'playing') current.startNew();
          break;
        case 'p':
        case 'P':
        case 'Escape':
          current.togglePause();
          break;
        case 'r':
        case 'R':
          current.startNew();
          break;
        case 'm':
        case 'M':
          setMuted((value) => !value);
          return;
        default:
          return;
      }

      if (current.status !== 'ready') soundRef.current?.unlock();
      setView(current.getView());
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'ArrowDown') gameRef.current!.setSoftDrop(false);
    };

    const onBlur = () => {
      gameRef.current!.setSoftDrop(false);
      gameRef.current!.pause();
      setView(gameRef.current!.getView());
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const handleTouch = (action: () => void) => (event: ReactPointerEvent) => {
    event.preventDefault();
    action();
    sync();
  };

  const paused = view.status === 'paused';
  const overlayVisible = view.status !== 'playing';

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="mark" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="brand-text">
            <h1>4TETRIS</h1>
            <p>четыре стакана · один ход</p>
          </div>
        </div>

        <div className="stats">
          <div className="stat">
            <span>Счёт</span>
            <b>{NUMBER.format(view.score)}</b>
            <i>рекорд {NUMBER.format(view.best)}</i>
          </div>
          <div className="stat">
            <span>Линии</span>
            <b>{view.lines}</b>
          </div>
          <div className="stat">
            <span>Уровень</span>
            <b>{view.level}</b>
          </div>
        </div>

        <div className="actions">
          <button
            className={`btn ${muted ? 'is-muted' : ''}`}
            onClick={(event) => {
              event.currentTarget.blur();
              setMuted((value) => !value);
            }}
          >
            {muted ? 'Звук ✕' : 'Звук ♪'}
          </button>
          <button
            className="btn"
            disabled={view.status === 'ready' || view.status === 'won' || view.status === 'lost'}
            onClick={(event) => {
              event.currentTarget.blur();
              togglePause();
            }}
          >
            {paused ? 'Продолжить' : 'Пауза'}
          </button>
          <button
            className="btn primary"
            onClick={(event) => {
              event.currentTarget.blur();
              start();
            }}
          >
            {view.status === 'ready' ? 'Играть' : 'Заново'}
          </button>
        </div>
      </header>

      <main className="stage">
        <div className="play">
          <div className="field" ref={fieldRef}>
            <canvas
              ref={canvasRef}
              className="board-canvas"
              role="img"
              aria-label="Игровое поле: четыре стакана вокруг общего центра"
            />
            {overlayVisible && (
              <div className="overlay">
                {view.status === 'ready' && (
                  <StartScreen best={view.best} onStart={start} />
                )}
                {view.status === 'paused' && (
                  <PauseScreen onResume={resume} onRestart={start} />
                )}
                {(view.status === 'won' || view.status === 'lost') && (
                  <EndScreen
                    status={view.status}
                    view={view}
                    onRestart={start}
                  />
                )}
              </div>
            )}
          </div>

          <div className="touch" aria-label="Сенсорное управление">
            <button
              type="button"
              onPointerDown={handleTouch(() => game.move(-1))}
              onContextMenu={(event) => event.preventDefault()}
            >
              ◀
            </button>
            <button
              type="button"
              onPointerDown={handleTouch(() => game.rotate(1))}
              onContextMenu={(event) => event.preventDefault()}
            >
              ⟳
            </button>
            <button
              type="button"
              onPointerDown={handleTouch(() => game.move(1))}
              onContextMenu={(event) => event.preventDefault()}
            >
              ▶
            </button>
            <button
              type="button"
              onPointerDown={handleTouch(() => game.setSoftDrop(true))}
              onPointerUp={() => game.setSoftDrop(false)}
              onPointerLeave={() => game.setSoftDrop(false)}
              onPointerCancel={() => game.setSoftDrop(false)}
              onContextMenu={(event) => event.preventDefault()}
            >
              ▼
            </button>
            <button
              type="button"
              onPointerDown={handleTouch(() => game.hardDrop())}
              onContextMenu={(event) => event.preventDefault()}
            >
              ⤓
            </button>
          </div>
        </div>

        <aside className="panel">
          <GoalsCard view={view} />

          <section className="card">
            <div className="card-head">
              <h2>Управление</h2>
            </div>
            <dl className="keys">
              <div>
                <dt>
                  <kbd>←</kbd>
                  <kbd>→</kbd>
                </dt>
                <dd>движение</dd>
              </div>
              <div>
                <dt>
                  <kbd>↑</kbd>
                  <kbd>X</kbd>
                </dt>
                <dd>поворот</dd>
              </div>
              <div>
                <dt>
                  <kbd>Z</kbd>
                </dt>
                <dd>поворот назад</dd>
              </div>
              <div>
                <dt>
                  <kbd>↓</kbd>
                </dt>
                <dd>ускорение</dd>
              </div>
              <div>
                <dt>
                  <kbd>Пробел</kbd>
                </dt>
                <dd>сброс</dd>
              </div>
              <div>
                <dt>
                  <kbd>P</kbd>
                </dt>
                <dd>пауза</dd>
              </div>
              <div>
                <dt>
                  <kbd>R</kbd>
                </dt>
                <dd>заново</dd>
              </div>
              <div>
                <dt>
                  <kbd>M</kbd>
                </dt>
                <dd>звук</dd>
              </div>
            </dl>
          </section>

          <p className="panel-note">
            Десять линий в одном стакане очищают один переполненный. Эти линии не идут в
            зачёт — победа только по десять зачётных в каждом.
          </p>
        </aside>
      </main>

      <footer className="footer">
        <span>одна фигура · четыре стакана · ноль права на ошибку</span>
        <span className="footer-dirs">↑ → ↓ ←</span>
      </footer>
    </div>
  );
}

function StartScreen({ best, onStart }: { best: number; onStart: () => void }) {
  return (
    <div className="modal">
      <p className="modal-kicker">головоломка на реакцию</p>
      <h2>
        Четыре стакана.
        <br />
        <em>Один ход.</em>
      </h2>
      <ul className="rules">
        <li>
          <b>04</b>
          <span>В каждом стакане своя фигура и своя очередь, но управление одно — оно применяется ко всем сразу.</span>
        </li>
        <li>
          <b>01</b>
          <span>Переполнился один стакан — игра продолжается. Проигрыш, когда переполнены все четыре.</span>
        </li>
        <li>
          <b>10</b>
          <span>Десять линий в одном стакане очищают один переполненный. Эти линии не идут в зачёт.</span>
        </li>
        <li>
          <b>✓</b>
          <span>Победа — по десять зачётных линий в каждом стакане.</span>
        </li>
      </ul>
      <button
        className="btn primary big"
        onClick={(event) => {
          event.currentTarget.blur();
          onStart();
        }}
      >
        Играть
      </button>
      <p className="modal-hint">Пробел или Enter</p>
      {best > 0 && <p className="modal-best">Рекорд: {NUMBER.format(best)}</p>}
    </div>
  );
}

function PauseScreen({
  onResume,
  onRestart,
}: {
  onResume: () => void;
  onRestart: () => void;
}) {
  return (
    <div className="modal small">
      <p className="modal-kicker">пауза</p>
      <h2>Дыши ровно.</h2>
      <p className="modal-sub">Четыре стакана никуда не денутся.</p>
      <div className="modal-actions">
        <button
          className="btn primary"
          onClick={(event) => {
            event.currentTarget.blur();
            onResume();
          }}
        >
          Продолжить
        </button>
        <button
          className="btn"
          onClick={(event) => {
            event.currentTarget.blur();
            onRestart();
          }}
        >
          Заново
        </button>
      </div>
      <p className="modal-hint">P или Esc</p>
    </div>
  );
}

function EndScreen({
  status,
  view,
  onRestart,
}: {
  status: Status;
  view: GameView;
  onRestart: () => void;
}) {
  const won = status === 'won';
  return (
    <div className={`modal small ${won ? 'win' : 'lose'}`}>
      <p className="modal-kicker">{won ? 'все четыре стакана закрыты' : 'все четыре стакана переполнены'}</p>
      <h2>{won ? 'Победа.' : 'Поражение.'}</h2>
      <p className="modal-sub">
        {won
          ? 'По десять зачётных линий в каждом стакане. Красиво.'
          : 'Ни одного живого стакана. В следующий раз — аккуратнее.'}
      </p>
      <div className="end-stats">
        <div>
          <span>Счёт</span>
          <b>{NUMBER.format(view.score)}</b>
        </div>
        <div>
          <span>Линии</span>
          <b>{view.lines}</b>
        </div>
        <div>
          <span>Зачёт</span>
          <b>{view.secured}/4</b>
        </div>
      </div>
      <button
        className="btn primary big"
        onClick={(event) => {
          event.currentTarget.blur();
          onRestart();
        }}
      >
        Ещё раз
      </button>
      <p className="modal-hint">R или Enter</p>
    </div>
  );
}

function GoalsCard({ view }: { view: GameView }) {
  return (
    <section className="card">
      <div className="card-head">
        <h2>Цели</h2>
        <span className={`card-badge ${view.secured === 4 ? 'done' : ''}`}>
          {view.secured}/4
        </span>
      </div>
      <div className="goals">
        {view.wells.map((well) => {
          const meta = WELL_META[well.dir];
          const pips = Math.min(10, well.progress);
          return (
            <div
              key={well.dir}
              className={`goal ${well.overflow ? 'dead' : ''} ${well.secured ? 'secured' : ''}`}
            >
              <span className="goal-arrow" aria-hidden="true">
                {meta.arrow}
              </span>
              <div className="goal-body">
                <div className="goal-line">
                  <span className="goal-name">{meta.name}</span>
                  <span className="goal-status">
                    {well.overflow
                      ? 'переполнен'
                      : well.secured
                        ? 'зачёт ✓'
                        : `${pips}/10`}
                  </span>
                </div>
                <div className="pips" aria-hidden="true">
                  {Array.from({ length: 10 }, (_, index) => (
                    <i key={index} className={index < pips ? 'on' : ''} />
                  ))}
                </div>
              </div>
              <span className="goal-next" title="Следующая фигура">
                <MiniPiece type={well.next} />
              </span>
            </div>
          );
        })}
      </div>
      <p className="card-note">
        10 линий → очистка одного переполненного · справа — следующая фигура
      </p>
    </section>
  );
}

function MiniPiece({ type }: { type: PieceType | null }) {
  if (!type) return null;
  const cells = shapeCells(type, 0);
  let minX = 9;
  let maxX = -9;
  let minY = 9;
  let maxY = -9;
  for (const cell of cells) {
    minX = Math.min(minX, cell.x);
    maxX = Math.max(maxX, cell.x);
    minY = Math.min(minY, cell.y);
    maxY = Math.max(maxY, cell.y);
  }
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const color = COLORS[type];

  return (
    <span
      className="mini-piece"
      aria-hidden="true"
      style={{
        gridTemplateColumns: `repeat(${width}, 6px)`,
        gridTemplateRows: `repeat(${height}, 6px)`,
      }}
    >
      {Array.from({ length: width * height }, (_, index) => {
        const x = minX + (index % width);
        const y = minY + Math.floor(index / width);
        const filled = cells.some((cell) => cell.x === x && cell.y === y);
        return (
          <i
            key={index}
            className={filled ? 'on' : ''}
            style={filled ? { background: color.base, boxShadow: `0 0 6px ${color.glow}` } : undefined}
          />
        );
      })}
    </span>
  );
}
