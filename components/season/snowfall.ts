// The falling snow, on canvas, without a library. Flakes have a depth, and
// depth decides everything about them: the far ones are small, dim and slow,
// the near ones large, soft and quick. They share one wind, so they move as
// air does rather than each on its own; scrolling shifts them by depth, and
// on a desktop the pointer stirs the ones it passes.
//
// Nearly all of it falls BEHIND the page's cards, so the figures stay clear;
// flakes that would cross a card settle on its top edge instead (`ledges`)
// and melt into the snow lying there (snowCaps.ts). A handful of plain dots
// fall in front, which puts the cards inside the snowfall and not on top of it.

export type SnowTheme = "light" | "dark";

/** A card's top edge, in viewport pixels. */
export type Ledge = { x0: number; x1: number; y: number };

type Flake = {
  /** Drawn over the cards instead of behind them. */
  front: boolean;
  x: number;
  y: number;
  /** 0 = far away, 1 = close. */
  z: number;
  size: number;
  fall: number;
  sway: number;
  swayRate: number;
  phase: number;
  angle: number;
  spin: number;
  sprite: number;
  alpha: number;
  /** A push from the pointer, dying away. */
  pushX: number;
  pushY: number;
  /** Stops at a card's edge instead of passing it. */
  settles: boolean;
  /** Seconds since it settled; -1 while falling. */
  settled: number;
};

export type Snowfall = {
  setTheme: (theme: SnowTheme) => void;
  stop: () => void;
};

const MELT_SECONDS = 1.6;
/** Snow this slow is smooth at thirty pictures a second, for half the work;
 *  while the page scrolls or the pointer goes through it, it gets them all. */
const REST_MS = 20;
const LIVELY_MS = 500;
const TAU = Math.PI * 2;
/** Flakes per square pixel of screen. */
const DENSITY = 1 / 5200;

// On white, white snow is invisible: the light theme draws it in the pale
// blue that snow has in shade, a little lighter in the middle.
const INK: Record<
  SnowTheme,
  { core: string; shade: string; crystal: string; haze: number }
> = {
  dark: {
    core: "255,255,255",
    shade: "255,255,255",
    crystal: "238,247,255",
    haze: 0.2,
  },
  light: {
    core: "172,204,231",
    shade: "126,167,204",
    crystal: "92,137,178",
    haze: 0.2,
  },
};

// Sprite indexes.
const SPECK = 0;
const DOT = 1;
const HAZE = 2;
const CRYSTAL = 3;
const CRYSTAL_KINDS = 4;

/** Sizes the sprites are drawn for, in CSS pixels (the largest they are
 *  shown at), so nothing is ever scaled up. */
const SPECK_PX = 5;
const DOT_PX = 10;
const HAZE_PX = 34;
const CRYSTAL_PX = 24;

function sprite(
  size: number,
  scale: number,
  draw: (c: CanvasRenderingContext2D) => void,
) {
  const el = document.createElement("canvas");
  el.width = el.height = Math.ceil(size * scale);
  const c = el.getContext("2d");
  if (c) {
    c.scale(el.width / size, el.height / size);
    c.translate(size / 2, size / 2);
    draw(c);
  }
  return el;
}

type Stop = [at: number, rgb: string, alpha: number];

const disc = (size: number, scale: number, stops: Stop[]) =>
  sprite(size, scale, (c) => {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, size / 2);
    for (const [at, rgb, a] of stops) g.addColorStop(at, `rgba(${rgb},${a})`);
    c.fillStyle = g;
    c.fillRect(-size / 2, -size / 2, size, size);
  });

/** A six-armed crystal; `branches` are [distance, length] along each arm. */
const crystal = (
  rgb: string,
  scale: number,
  branches: [number, number][],
  heart: number,
) =>
  sprite(CRYSTAL_PX, scale, (c) => {
    c.strokeStyle = `rgb(${rgb})`;
    c.lineCap = "round";
    c.lineWidth = 1.25;
    c.beginPath();
    for (let arm = 0; arm < 6; arm++) {
      const a = (arm * Math.PI) / 3;
      const [sin, cos] = [Math.sin(a), Math.cos(a)];
      const at = (x: number, y: number): [number, number] => [
        x * cos - y * sin,
        x * sin + y * cos,
      ];
      c.moveTo(...at(0, -heart));
      c.lineTo(...at(0, -10.8));
      for (const [from, len] of branches) {
        for (const side of [-1, 1]) {
          c.moveTo(...at(0, -from));
          c.lineTo(...at(side * len * 0.82, -from - len * 0.57));
        }
      }
    }
    c.stroke();
    if (heart > 0) {
      c.beginPath();
      for (let i = 0; i <= 6; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 6;
        c.lineTo(Math.cos(a) * heart * 1.1, Math.sin(a) * heart * 1.1);
      }
      c.stroke();
    }
  });

/** The house mark (both houses share its shape) as a crystal: four arms of
 *  two cut blades. One crystal in a few is this one. */
const markCrystal = (rgb: string, scale: number) =>
  sprite(CRYSTAL_PX, scale, (c) => {
    c.fillStyle = `rgb(${rgb})`;
    c.scale(11 / 105, 11 / 105);
    for (let arm = 0; arm < 4; arm++) {
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(side * 9, -105);
        c.lineTo(side * 9, -17);
        c.lineTo(side * 27, -36);
        c.lineTo(side * 27, -87);
        c.closePath();
        c.fill();
      }
      c.rotate(Math.PI / 2);
    }
  });

function makeSprites(theme: SnowTheme, scale: number) {
  const { core, shade, crystal: line } = INK[theme];
  return [
    disc(SPECK_PX, scale, [
      [0, shade, 1],
      [0.5, shade, 0.92],
      [1, shade, 0],
    ]),
    disc(DOT_PX, scale, [
      [0, core, 1],
      [0.4, core, 0.96],
      [0.66, shade, 0.62],
      [1, shade, 0],
    ]),
    disc(HAZE_PX, scale, [
      [0, shade, 0.62],
      [0.35, shade, 0.5],
      [0.7, shade, 0.17],
      [1, shade, 0],
    ]),
    crystal(line, scale, [[4.4, 3.9], [7.6, 2.7]], 2.1),
    crystal(line, scale, [[3, 2.7], [5.8, 3.7], [8.6, 2]], 0),
    crystal(line, scale, [[6.6, 3.6]], 3.2),
    markCrystal(line, scale),
  ];
}

export function startSnowfall(
  /** `front` may be left out: then everything falls on the one canvas. */
  canvases: { back: HTMLCanvasElement; front?: HTMLCanvasElement | null },
  options: {
    theme: SnowTheme;
    /** Current card edges; asked for a few times a second. */
    ledges?: () => Ledge[];
  },
): Snowfall {
  const backCtx = canvases.back.getContext("2d");
  if (!backCtx) return { setTheme: () => {}, stop: () => {} };
  const back: CanvasRenderingContext2D = backCtx;
  const front = canvases.front?.getContext("2d") ?? null;

  let theme = options.theme;
  let scale = 1;
  let sprites: HTMLCanvasElement[] = [];
  let width = 0;
  let height = 0;
  let flakes: Flake[] = [];
  let ledges: Ledge[] = [];
  let frame = 0;
  let nap = 0;
  let livelyUntil = 0;
  let last = 0;
  let clock = Math.random() * 100;
  let shown = 0;
  let scrollY = window.scrollY;
  let ledgesAt = 0;
  let wind = 0;
  let gustAt = clock + 12;
  let gustEnd = 0;
  let gustPower = 0;
  const pointer = { x: -999, y: -999, vx: 0, vy: 0, at: 0 };

  const rand = (a: number, b: number) => a + Math.random() * (b - a);

  function reset(f: Flake, anywhere: boolean) {
    // Many far flakes, few near ones; the ones in front are all near.
    const z = f.front ? rand(0.5, 0.95) : Math.pow(Math.random(), 1.6);
    f.z = z;
    f.x = rand(-20, width + 20);
    f.y = anywhere ? rand(-20, height) : rand(-60, -14);
    f.fall = 17 + z * 42 + rand(-3, 6);
    f.sway = rand(4, 11) + z * 9;
    f.swayRate = rand(0.35, 0.95);
    f.phase = rand(0, TAU);
    f.angle = rand(0, TAU);
    f.spin = rand(-0.4, 0.4);
    f.pushX = f.pushY = 0;
    f.settled = -1;

    const kind = Math.random();
    if (!f.front && z > 0.42 && kind < 0.3) {
      f.sprite = CRYSTAL + Math.floor(Math.random() * CRYSTAL_KINDS);
      f.size = 12 + z * 11;
      f.alpha = 0.55 + z * 0.4;
    } else if (!f.front && z > 0.6 && kind < 0.55) {
      f.sprite = HAZE;
      f.size = 16 + z * 18;
      f.alpha = INK[theme].haze;
    } else if (z > 0.3) {
      f.sprite = DOT;
      f.size = 3.4 + z * 4.6;
      f.alpha = 0.62 + z * 0.36;
    } else {
      f.sprite = SPECK;
      f.size = 2 + z * 7;
      f.alpha = 0.5 + z * 0.9;
    }
    // Out-of-focus discs never come to rest; they are nowhere near a card.
    f.settles =
      f.sprite !== HAZE && z > 0.12 && Math.random() < (f.front ? 0.35 : 0.72);
  }

  function resize() {
    const w = canvases.back.clientWidth;
    const h = canvases.back.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    // Snow is soft: a large screen gets by with fewer pixels than it has.
    scale = Math.min(window.devicePixelRatio || 1, w * h > 1_200_000 ? 1.5 : 2);
    for (const c of [back, front]) {
      if (!c) continue;
      c.canvas.width = Math.round(w * scale);
      c.canvas.height = Math.round(h * scale);
      c.imageSmoothingQuality = "high";
    }
    sprites = makeSprites(theme, scale);
    width = w;
    height = h;

    const total = Math.round(Math.min(240, Math.max(58, w * h * DENSITY)));
    const inFront = front
      ? Math.round(Math.min(22, Math.max(8, 5 + (w * h) / 95_000)))
      : 0;
    flakes = Array.from({ length: total + inFront }, (_, i) => {
      const f = { front: i >= total } as Flake;
      reset(f, true);
      return f;
    });
    ledgesAt = 0;
  }

  const ask = () => {
    nap = 0;
    frame = requestAnimationFrame(step);
  };
  /** Something moves on the page: no more naps for a moment. */
  const liven = () => {
    livelyUntil = performance.now() + LIVELY_MS;
    if (!nap) return;
    window.clearTimeout(nap);
    ask();
  };

  function step(now: number) {
    if (now < livelyUntil) ask();
    else nap = window.setTimeout(ask, REST_MS);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    clock += dt;
    shown = Math.min(1, shown + dt / 1.8);

    // The page moved: near flakes follow it more than far ones.
    const scrolled = Math.max(-240, Math.min(240, window.scrollY - scrollY));
    const jumped = window.scrollY !== scrollY;
    scrollY = window.scrollY;
    if (options.ledges && (jumped || now - ledgesAt > 400)) {
      ledges = options.ledges();
      ledgesAt = now;
    }

    // One wind for all of them, with a gust now and then.
    if (clock > gustAt) {
      gustPower = rand(26, 58) * (Math.random() < 0.5 ? -1 : 1);
      gustEnd = clock + rand(3, 6);
      gustAt = gustEnd + rand(14, 30);
    }
    const breeze =
      clock < gustEnd
        ? gustPower
        : 8 * Math.sin(clock * 0.13) + 5 * Math.sin(clock * 0.31);
    wind += (breeze - wind) * Math.min(1, dt * 0.7);
    pointer.vx *= Math.exp(-6 * dt);
    pointer.vy *= Math.exp(-6 * dt);

    for (const c of [back, front]) {
      if (!c) continue;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, c.canvas.width, c.canvas.height);
      c.setTransform(scale, 0, 0, scale, 0, 0);
    }
    for (const f of flakes) {
      move(f, dt, scrolled);
      draw(f);
    }
  }

  function move(f: Flake, dt: number, scrolled: number) {
    if (f.settled >= 0) {
      // Lying on a card: it goes where the card goes, and melts.
      f.settled += dt;
      f.y -= scrolled;
      if (f.settled > MELT_SECONDS) reset(f, false);
      return;
    }

    const flow =
      7 * Math.sin(f.y * 0.006 + clock * 0.5) +
      4 * Math.sin(f.x * 0.004 - clock * 0.37 + f.z * 3);

    const near = 1 - Math.hypot(f.x - pointer.x, f.y - pointer.y) / 130;
    if (near > 0) {
      f.pushX += pointer.vx * near * 2.6 * dt;
      f.pushY += pointer.vy * near * 2.6 * dt;
    }
    const drag = Math.exp(-1.8 * dt);
    f.pushX *= drag;
    f.pushY *= drag;

    const before = f.y;
    f.x +=
      (wind * (0.35 + f.z) +
        flow * (0.4 + f.z * 0.6) +
        f.sway * Math.cos(f.phase + clock * f.swayRate) +
        f.pushX) *
      dt;
    f.y += (f.fall + f.pushY) * dt - scrolled * (0.06 + f.z * 0.3);
    f.angle += f.spin * dt;

    if (f.settles && scrolled === 0) {
      for (const l of ledges) {
        const rest = l.y - f.size * 0.3;
        if (before <= rest && f.y >= rest && f.x > l.x0 && f.x < l.x1) {
          f.y = rest;
          f.settled = 0;
          return;
        }
      }
    }
    if (f.y > height + 24) reset(f, false);
    else if (f.y < -70) f.y = height + rand(0, 20);
    if (f.x < -30) f.x = width + 24;
    else if (f.x > width + 30) f.x = -24;
  }

  function draw(f: Flake) {
    if (f.y > height + 24 || f.y < -24) return;
    const c = f.front && front ? front : back;
    const melt = f.settled < 0 ? 1 : 1 - f.settled / MELT_SECONDS;
    const half = f.size / 2;
    if (f.sprite < CRYSTAL) {
      c.globalAlpha = f.alpha * shown * melt;
      c.drawImage(sprites[f.sprite], f.x - half, f.y - half, f.size, f.size);
      return;
    }
    // Crystals turn over as they fall, and catch the light when they face us.
    const facing = Math.cos(f.phase + clock * (0.5 + f.swayRate));
    const flat = 0.45 + 0.55 * Math.abs(facing);
    const cos = Math.cos(f.angle) * scale;
    const sin = Math.sin(f.angle) * scale;
    c.globalAlpha = f.alpha * shown * melt * (0.62 + 0.38 * Math.abs(facing));
    c.setTransform(cos * flat, sin * flat, -sin, cos, f.x * scale, f.y * scale);
    c.drawImage(sprites[f.sprite], -half, -half, f.size, f.size);
    c.setTransform(scale, 0, 0, scale, 0, 0);
  }

  const rest = () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(nap);
    nap = 0;
  };
  const play = () => {
    rest();
    if (document.hidden) return;
    last = performance.now();
    scrollY = window.scrollY;
    ask();
  };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    liven();
    const gap = (e.timeStamp - pointer.at) / 1000;
    if (gap > 0 && gap < 0.2) {
      const cap = (v: number) => Math.max(-900, Math.min(900, v));
      pointer.vx = cap((e.clientX - pointer.x) / gap);
      pointer.vy = cap((e.clientY - pointer.y) / gap);
    }
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.at = e.timeStamp;
  };

  const observer = new ResizeObserver(resize);
  observer.observe(canvases.back);
  resize();
  document.addEventListener("visibilitychange", play);
  window.addEventListener("scroll", liven, { passive: true });
  window.addEventListener("pointermove", onPointer, { passive: true });
  play();

  return {
    setTheme(next) {
      theme = next;
      sprites = makeSprites(theme, scale);
      for (const f of flakes) if (f.sprite === HAZE) f.alpha = INK[theme].haze;
    },
    stop() {
      rest();
      observer.disconnect();
      document.removeEventListener("visibilitychange", play);
      window.removeEventListener("scroll", liven);
      window.removeEventListener("pointermove", onPointer);
      flakes = [];
      for (const c of [back, front]) {
        c?.setTransform(1, 0, 0, 1, 0, 0);
        c?.clearRect(0, 0, c.canvas.width, c.canvas.height);
      }
    },
  };
}
