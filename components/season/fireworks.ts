// The fireworks of the midnight scene, on two stacked canvases: `glow` is
// cleared every frame (the light a shell throws on the sky and the water, and
// the year written in sparks), `trails` only fades, so every spark leaves a
// tail that goes out by itself.

type Colour = "gold" | "white" | "green" | "blue" | "red" | "ice";

const RGB: Record<Colour, readonly [number, number, number]> = {
  gold: [255, 186, 84],
  white: [255, 238, 208],
  green: [52, 224, 122],
  blue: [84, 146, 255],
  red: [255, 72, 76],
  ice: [138, 214, 255],
};
const COLOURS = Object.keys(RGB) as Colour[];
/** A colour with this much white in it. */
const ink = (colour: Colour, white: number, alpha: number) =>
  `rgba(${RGB[colour].map((c) => Math.round(c + (255 - c) * white)).join()},${alpha})`;

type Kind = "peony" | "willow" | "ring" | "mark";
type Shell = {
  kind: Kind;
  colour: Colour;
  /** A smaller ball of another colour inside. */
  core?: Colour;
  /** The colour its sparks change to on the way. */
  turn?: Colour;
  size: number;
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  colour: Colour;
  drag: number;
  weight: number;
  /** Glitters as it goes out. */
  crackle: boolean;
  turn?: Colour;
  /** Flies unlit until this age. */
  dark: number;
};
/** One spark of the written year: it belongs somewhere. */
type Letter = Spark & { homeX: number; homeY: number; phase: number };
type Rocket = {
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  age: number;
  flight: number;
  shell: Shell | null;
};
type Light = { x: number; y: number; age: number; life: number; size: number; colour: Colour };

export type Fireworks = {
  /** Shell after shell, for as long as the scene stays open. */
  show: () => void;
  /** The rocket that bursts into the year, `seconds` from now. */
  fuse: (year: HTMLElement, seconds: number) => void;
  /** Midnight: the year in sparks where `year` stands, then the big shells. */
  midnight: (year: HTMLElement) => void;
  /** A shell to this point of the sky. */
  at: (x: number, y: number) => void;
  stop: () => void;
};

/** Where the shells open, in this order, so that the eye travels and no two in
 *  a row meet: across the screen, down to the water (both 0–1), and how large.
 *  High ones are near, low ones far off behind the towers and roofs. A wide
 *  screen has its sky beside the words, a tall one between them and the city. */
type Stand = readonly [x: number, y: number, size: number];
const WIDE: readonly Stand[] = [
  [0.17, 0.3, 1], [0.84, 0.36, 0.95], [0.53, 0.6, 0.62], [0.91, 0.15, 0.8], [0.08, 0.54, 0.6],
  [0.72, 0.56, 0.7], [0.27, 0.5, 0.78], [0.95, 0.56, 0.55], [0.07, 0.14, 0.85], [0.42, 0.62, 0.5],
  [0.78, 0.2, 0.9], [0.24, 0.16, 0.72], [0.64, 0.6, 0.55],
];
const TALL: readonly Stand[] = [
  [0.22, 0.5, 0.95], [0.8, 0.47, 1], [0.48, 0.57, 0.75], [0.86, 0.12, 0.85], [0.12, 0.62, 0.55],
  [0.64, 0.51, 0.92], [0.15, 0.13, 0.88], [0.9, 0.63, 0.55], [0.4, 0.49, 1], [0.55, 0.08, 0.9],
  [0.28, 0.61, 0.6], [0.74, 0.58, 0.66],
];

const TAU = Math.PI * 2;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(list: readonly T[]): T =>
  list[Math.floor(Math.random() * list.length)];

function disc(px: number, stops: [number, string][]) {
  const el = document.createElement("canvas");
  el.width = el.height = px;
  const c = el.getContext("2d");
  if (c) {
    const g = c.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
    for (const [at, colour] of stops) g.addColorStop(at, colour);
    c.fillStyle = g;
    c.fillRect(0, 0, px, px);
  }
  return el;
}

/** The outline of the house mark, as points around its middle: the shape
 *  both houses wear, thrown into the sky once. */
function markPoints(): [number, number][] {
  const blade: [number, number][] = [[9, 105], [9, 17], [27, 36], [27, 87]];
  const points: [number, number][] = [];
  for (let arm = 0; arm < 4; arm++) {
    const [cos, sin] = [[1, 0], [0, 1], [-1, 0], [0, -1]][arm];
    for (const side of [-1, 1]) {
      blade.forEach(([x0, y0], i) => {
        const [x1, y1] = blade[(i + 1) % blade.length];
        const steps = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 15));
        for (let s = 0; s < steps; s++) {
          const x = side * (x0 + ((x1 - x0) * s) / steps);
          const y = -(y0 + ((y1 - y0) * s) / steps);
          points.push([(x * cos - y * sin) / 105, (x * sin + y * cos) / 105]);
        }
      });
    }
  }
  return points;
}

/** Points inside the letters of an element, in screen pixels. */
function letterPoints(el: HTMLElement): { points: [number, number][]; gap: number } {
  const box = el.getBoundingClientRect();
  const css = getComputedStyle(el);
  const px = parseFloat(css.fontSize);
  const gap = px / 26;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(box.width));
  canvas.height = Math.max(1, Math.ceil(box.height));
  const c = canvas.getContext("2d", { willReadFrequently: true });
  if (!c) return { points: [], gap };
  c.font = `${css.fontWeight} ${px}px ${css.fontFamily}`;
  if ("letterSpacing" in c) c.letterSpacing = css.letterSpacing;
  const text = el.textContent ?? "";
  const m = c.measureText(text);
  const up = m.fontBoundingBoxAscent;
  c.fillText(
    text,
    (box.width - m.width) / 2,
    (box.height - up - m.fontBoundingBoxDescent) / 2 + up,
  );
  const { data } = c.getImageData(0, 0, canvas.width, canvas.height);
  const points: [number, number][] = [];
  for (let y = gap / 2; y < canvas.height; y += gap) {
    for (let x = gap / 2; x < canvas.width; x += gap) {
      const i = (Math.floor(y) * canvas.width + Math.floor(x)) * 4 + 3;
      if (data[i] > 128)
        points.push([
          box.left + x + rand(-0.3, 0.3) * gap,
          box.top + y + rand(-0.3, 0.3) * gap,
        ]);
    }
  }
  return { points, gap };
}

export function startFireworks(
  canvases: { glow: HTMLCanvasElement; trails: HTMLCanvasElement },
  options: {
    house: Colour;
    /** Where the water begins, in pixels from the top. */
    waterline: (width: number, height: number) => number;
    /** One picture of the show instead of the show. */
    still: boolean;
  },
): Fireworks {
  const nothing = () => {};
  const glowCtx = canvases.glow.getContext("2d");
  const trailCtx = canvases.trails.getContext("2d");
  if (!glowCtx || !trailCtx)
    return { show: nothing, fuse: nothing, midnight: nothing, at: nothing, stop: nothing };
  const glow: CanvasRenderingContext2D = glowCtx;
  const trails: CanvasRenderingContext2D = trailCtx;

  const dots = {} as Record<Colour, HTMLCanvasElement>;
  const halos = {} as Record<Colour, HTMLCanvasElement>;
  for (const colour of COLOURS) {
    dots[colour] = disc(32, [
      [0, ink(colour, 0.72, 1)],
      [0.2, ink(colour, 0.5, 1)],
      [0.38, ink(colour, 0.08, 0.86)],
      [0.62, ink(colour, 0, 0.26)],
      [1, ink(colour, 0, 0)],
    ]);
    halos[colour] = disc(128, [
      [0, ink(colour, 0.1, 0.62)],
      [0.22, ink(colour, 0, 0.3)],
      [0.55, ink(colour, 0, 0.08)],
      [1, ink(colour, 0, 0)],
    ]);
  }
  const mark = markPoints();

  let width = 0;
  let height = 0;
  let water = 0;
  /** Everything is sized for a 390px phone and grows with the screen. */
  let unit = 1;
  let frame = 0;
  let last = 0;
  let clock = 0;
  /** Fading still owed to the trails. */
  let owed = 0;
  /** How long a frame has been taking of late, in seconds. */
  let pace = 1 / 60;
  let sparks: Spark[] = [];
  let letters: Letter[] = [];
  let rockets: Rocket[] = [];
  let lights: Light[] = [];
  /** What is still to come: at which second of the clock, and what. */
  let score: { at: number; run: () => void }[] = [];
  let letGoAt = Infinity;

  function resize() {
    const w = canvases.trails.clientWidth;
    const h = canvases.trails.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    const scale = Math.min(window.devicePixelRatio || 1, w * h > 1_200_000 ? 1.25 : 2);
    for (const c of [glow, trails]) {
      c.canvas.width = Math.round(w * scale);
      c.canvas.height = Math.round(h * scale);
      c.setTransform(scale, 0, 0, scale, 0, 0);
    }
    width = w;
    height = h;
    water = options.waterline(w, h);
    unit = Math.min(2, Math.max(0.8, Math.min(w, h * 0.8) / 390));
    if (options.still) picture();
  }

  function spark(s: Partial<Spark> & Pick<Spark, "x" | "y" | "colour">) {
    // A slow phone sheds the newest sparks, never the frame rate.
    if (sparks.length > 1100) return;
    sparks.push({
      vx: 0,
      vy: 0,
      age: 0,
      life: 1.6,
      size: 3.4 * unit,
      drag: 1.9,
      weight: 34 * unit,
      crackle: false,
      dark: 0,
      ...s,
    });
  }

  function light(x: number, y: number, colour: Colour, size: number, life = 1) {
    lights.push({ x, y, colour, size, life, age: 0 });
  }

  function burst(x: number, y: number, shell: Shell) {
    const { kind, colour, core, turn } = shell;
    const reach = 92 * unit * shell.size; // how far the sparks get
    light(x, y, colour, reach * 4.2);
    const at = { x, y };

    if (kind === "mark") {
      // One speed for the whole shape, so it opens without losing its form.
      for (const [px, py] of mark) {
        spark({ ...at, colour, vx: px * reach * 2.3, vy: py * reach * 2.3, life: rand(2.2, 2.7), size: 3.9 * unit, drag: 2, weight: 16 * unit, dark: 0.4 });
      }
      return;
    }
    if (kind === "ring") {
      const lean = rand(0.25, 0.5);
      const tilt = rand(0, TAU);
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * TAU;
        const rx = Math.cos(a);
        const ry = Math.sin(a) * lean;
        const v = reach * 2.1;
        spark({ ...at, colour, vx: (rx * Math.cos(tilt) - ry * Math.sin(tilt)) * v, vy: (rx * Math.sin(tilt) + ry * Math.cos(tilt)) * v, life: rand(1.5, 1.9), dark: 0.24 });
      }
      if (core) burst(x, y, { kind: "peony", colour: core, size: shell.size * 0.5 });
      return;
    }

    // Evenly over a ball, seen from outside: that is what makes it round.
    // Where frames come slowly, fewer sparks bring the time back.
    const share = pace > 0.027 ? 0.6 : 1;
    const ball = (count: number, speed: number, over: Partial<Spark> & { colour: Colour }) => {
      for (let i = 0; i < count * share; i++) {
        const v = rand(-1, 1);
        const a = rand(0, TAU);
        const r = Math.sqrt(1 - v * v);
        const s = speed * rand(0.9, 1.06);
        spark({ ...at, vx: Math.cos(a) * r * s, vy: v * s, ...over });
      }
    };
    if (kind === "willow") {
      ball(74, reach * 1.75, { colour, life: rand(2.5, 3.1), drag: 1.35, weight: 46 * unit, size: 2.9 * unit, crackle: true });
      return;
    }
    // Far off, the sparks are finer too.
    const size = (2.2 + 1.3 * Math.min(1, shell.size)) * unit;
    ball(30 + 58 * shell.size, reach * 2, { colour, turn, size, life: rand(1.5, 2), crackle: Math.random() < 0.4 });
    if (core) ball(30, reach * 0.95, { colour: core, size, life: rand(1.2, 1.6) });
  }

  function launch(
    toX: number,
    toY: number,
    shell: Shell | null,
    flight = rand(1.05, 1.4),
    fromX = toX + rand(-0.09, 0.09) * width,
  ) {
    rockets.push({ x: fromX, y: water, fromX, fromY: water, toX, toY, age: 0, flight, shell });
  }

  const after = (seconds: number, run: () => void) => {
    score.push({ at: clock + seconds, run });
  };

  function anyShell(size: number): Shell {
    const kind = pick(["peony", "peony", "peony", "willow", "ring"] as const);
    const colour = kind === "willow" ? "gold" : pick(COLOURS);
    return {
      kind,
      colour,
      core: Math.random() < 0.5 ? pick(COLOURS) : undefined,
      turn: Math.random() < 0.4 ? pick(COLOURS) : undefined,
      size,
    };
  }

  /** What goes up together, once every few shells. */
  const figures: ((size: number) => void)[] = [
    // A fan of small shells from one boat.
    (size) => {
      const x = pick([0.24, 0.5, 0.76]);
      const colour = pick(COLOURS);
      const reach = Math.min(width * 0.3, height * 0.24);
      for (let i = -2; i <= 2; i++) {
        const a = i * 0.42;
        launch(
          x * width + Math.sin(a) * reach,
          water * 0.76 - Math.cos(a) * reach * 0.9,
          { kind: "peony", colour: i % 2 ? "white" : colour, size: 0.4 * size },
          1.05 + Math.abs(i) * 0.09,
          x * width,
        );
      }
    },
    // The same shell left and right.
    (size) => {
      const shell: Shell = { kind: "ring", colour: pick(COLOURS), core: "white", size: 0.8 * size };
      const y = rand(0.36, 0.5) * water;
      for (const x of [0.2, 0.8]) launch(x * width, y, shell, 1.2);
    },
    // Golden rain.
    (size) => {
      [0.22, 0.5, 0.78].forEach((x, i) =>
        after(i * 0.28, () =>
          launch(x * width, water * (i === 1 ? 0.5 : 0.42), { kind: "willow", colour: "gold", size: 0.8 * size }),
        ),
      );
    },
    // The flag's three colours, side by side.
    (size) => {
      (["blue", "red", "green"] as const).forEach((colour, i) =>
        after(i * 0.2, () =>
          launch(width * (0.24 + 0.26 * i), water * 0.48, { kind: "peony", colour, core: "white", size: 0.72 * size }, 1.15),
        ),
      );
    },
  ];

  /** Goes on for as long as the scene stays open. */
  function show(size: number) {
    const stands = width > height ? WIDE : TALL;
    let stand = Math.floor(rand(0, stands.length));
    let figure = Math.floor(rand(0, figures.length));
    let single = 5;
    const spot = (): [number, number, Shell] => {
      const [x, y, s] = stands[stand++ % stands.length];
      return [
        width * (x + rand(-0.03, 0.03)),
        water * (y + rand(-0.03, 0.03)),
        anyShell(size * s * rand(0.88, 1.12)),
      ];
    };
    const next = () => {
      if (single-- > 0) {
        launch(...spot());
        after(rand(0.36, 0.7), next);
        return;
      }
      single = 5 + Math.floor(rand(0, 3));
      figures[figure++ % figures.length](size);
      after(rand(1.1, 1.5), next);
    };
    // The curtain rises on a sky that is lit already.
    if (!rockets.length && !sparks.length)
      for (const wait of [0.05, 0.45, 0.9]) after(wait, () => burst(...spot()));
    next();
  }

  /** For those who asked their device for less motion: the same sky, caught
   *  in one picture. */
  function picture() {
    trails.clearRect(0, 0, width, height);
    sparks = [];
    const stands = width > height ? WIDE : TALL;
    const shells: Shell[] = [
      { kind: "willow", colour: "gold", size: 1 },
      { kind: "peony", colour: "green", core: "white", size: 1 },
      { kind: "ring", colour: "ice", core: "red", size: 1 },
      { kind: "peony", colour: "red", core: "gold", size: 1 },
      { kind: "peony", colour: "blue", core: "white", size: 1 },
    ];
    for (let i = 0; i < 74; i++) {
      const shell = i % 13 === 0 ? shells[i / 13] : undefined;
      const [x, y, size] = stands[Math.floor(i / 13)];
      if (shell) burst(x * width, y * water, { ...shell, size: size * 1.05 });
      drawTrails(1 / 60);
    }
    lights = [];
  }

  function writeYear(el: HTMLElement) {
    const box = el.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const { points, gap } = letterPoints(el);
    letters = points.map(([homeX, homeY]) => {
      const a = rand(0, TAU);
      const v = rand(0.1, 1) * 420 * unit;
      return {
        x: cx,
        y: cy,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        homeX,
        homeY,
        age: 0,
        life: Infinity,
        size: gap * rand(1.5, 2.1),
        colour: Math.random() < 0.2 ? "white" : "gold",
        drag: 0,
        weight: 0,
        crackle: false,
        dark: 0,
        phase: rand(0, TAU),
      };
    });
    letGoAt = clock + 3.5;
    light(cx, cy, "white", 900 * unit, 1.5);
    burst(cx, cy, { kind: "peony", colour: "gold", core: "white", size: 1.9 });
  }

  function step(now: number) {
    frame = requestAnimationFrame(step);
    const dt = Math.min(0.045, (now - last) / 1000 || 0.016);
    last = now;
    clock += dt;
    pace += (dt - pace) * 0.04;

    const due = score.filter((s) => s.at <= clock);
    if (due.length) {
      score = score.filter((s) => s.at > clock);
      due.forEach((s) => s.run());
    }

    glow.globalCompositeOperation = "source-over";
    glow.clearRect(0, 0, width, height);
    glow.globalCompositeOperation = "lighter";
    drawLights(dt);
    drawTrails(dt);
    drawLetters(dt);
  }

  function drawTrails(dt: number) {
    // Faded a little every frame, 8-bit colours stop short of nothing and a
    // haze stays in the sky for good. So: every fourth frame, four times as
    // much, which gets them down to where nobody can see it.
    owed += 4.6 * dt;
    if (owed > 0.3) {
      trails.globalCompositeOperation = "destination-out";
      trails.globalAlpha = 1 - Math.exp(-owed);
      trails.fillRect(0, 0, width, height);
      owed = 0;
    }
    // Not "lighter": tails laid over themselves would all burn out to white.
    trails.globalCompositeOperation = "source-over";
    drawRockets(dt);
    drawSparks(dt);
  }

  function drawLights(dt: number) {
    lights = lights.filter((l) => (l.age += dt) < l.life);
    for (const l of lights) {
      const a = Math.pow(1 - l.age / l.life, 1.6);
      const s = l.size;
      glow.globalAlpha = a * 0.62;
      glow.drawImage(halos[l.colour], l.x - s / 2, l.y - s / 2, s, s);
      // On the water it lies as a long streak below the shell.
      const deep = height - water;
      const wide = s * 0.3;
      glow.globalAlpha = a * 0.8;
      glow.save();
      glow.beginPath();
      glow.rect(0, water, width, deep);
      glow.clip();
      glow.drawImage(halos[l.colour], l.x - wide / 2, water - deep * 0.9, wide, deep * 2);
      glow.restore();
    }
  }

  function drawRockets(dt: number) {
    const gone: Rocket[] = [];
    for (const r of rockets) {
      r.age += dt;
      const t = Math.min(1, r.age / r.flight);
      const ease = 1 - (1 - t) * (1 - t);
      const x = r.fromX + (r.toX - r.fromX) * t;
      const y = r.fromY + (r.toY - r.fromY) * ease;
      trails.globalAlpha = 0.8 * (1 - t * 0.5);
      const s = 4.4 * unit;
      const beads = Math.min(6, Math.ceil(Math.hypot(x - r.x, y - r.y) / (s * 0.6)) || 1);
      for (let i = 1; i <= beads; i++) {
        const k = i / beads;
        trails.drawImage(dots.gold, r.x + (x - r.x) * k - s / 2, r.y + (y - r.y) * k - s / 2, s, s);
      }
      r.x = x;
      r.y = y;
      if (Math.random() < 0.5)
        spark({ x, y, colour: "gold", vx: rand(-9, 9), vy: rand(10, 34), life: rand(0.25, 0.6), size: 2.1 * unit });
      if (t >= 1) gone.push(r);
    }
    if (!gone.length) return;
    rockets = rockets.filter((r) => !gone.includes(r));
    for (const r of gone) if (r.shell) burst(r.toX, r.toY, r.shell);
  }

  function drawSparks(dt: number) {
    let kept = 0;
    for (const s of sparks) {
      s.age += dt;
      if (s.age >= s.life || s.y > water) continue;
      const drag = Math.exp(-s.drag * dt);
      s.vx *= drag;
      s.vy = s.vy * drag + s.weight * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      sparks[kept++] = s;
      if (s.age < s.dark) continue;

      const done = s.age / s.life;
      let a = done < 0.55 ? 1 : 1 - (done - 0.55) / 0.45;
      if (s.crackle && done > 0.6) a *= Math.random() < 0.45 ? 1.6 : 0.25;
      const size = s.size * (1.15 - done * 0.45);
      const dot = dots[s.turn && done > 0.36 ? s.turn : s.colour];
      trails.globalAlpha = Math.min(1, a);
      // Far between two frames, the tail would fall into beads.
      const beads = Math.min(4, Math.ceil(Math.hypot(s.vx, s.vy) * dt / (size * 0.75)) || 1);
      for (let i = 0; i < beads; i++) {
        const back = (i / beads) * dt;
        trails.drawImage(dot, s.x - s.vx * back - size / 2, s.y - s.vy * back - size / 2, size, size);
      }
    }
    sparks.length = kept;
  }

  function drawLetters(dt: number) {
    if (!letters.length) return;
    const falling = clock > letGoAt;
    for (const s of letters) {
      s.age += dt;
      if (falling) {
        if (s.life === Infinity) {
          s.age = rand(-0.5, 0);
          s.life = rand(1.1, 2);
          s.vx = rand(-12, 12);
          s.vy = 0;
        }
        if (s.age > 0) s.vy += 52 * unit * dt;
      } else {
        // A spring home, a little too eager, so the figures settle visibly.
        const pull = 30;
        const damp = Math.exp(-7.2 * dt);
        s.vx = (s.vx + (s.homeX - s.x) * pull * dt) * damp;
        s.vy = (s.vy + (s.homeY - s.y) * pull * dt) * damp;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const fade = s.life === Infinity ? 1 : Math.max(0, 1 - Math.max(0, s.age) / s.life);
      glow.globalAlpha = fade * (0.72 + 0.28 * Math.sin(clock * 9 + s.phase));
      glow.drawImage(dots[s.colour], s.x - s.size / 2, s.y - s.size / 2, s.size, s.size);
    }
    if (falling) letters = letters.filter((s) => s.age < s.life);
  }

  const play = () => {
    cancelAnimationFrame(frame);
    if (document.hidden || options.still) return;
    last = performance.now();
    frame = requestAnimationFrame(step);
  };
  const sizes = new ResizeObserver(resize);
  sizes.observe(canvases.trails);
  resize();
  document.addEventListener("visibilitychange", play);
  play();

  return {
    show: () => show(1),
    fuse(year, seconds) {
      const box = year.getBoundingClientRect();
      launch(box.left + box.width / 2, box.top + box.height / 2, null, seconds);
    },
    midnight(year) {
      score = [];
      const { house } = options;
      const other: Colour = house === "green" ? "blue" : "green";
      const shell = (at: number, x: number, y: number, s: Shell) =>
        after(at, () => launch(width * x, water * y, s, 1.2));
      writeYear(year);
      shell(0.5, 0.2, 0.3, { kind: "peony", colour: house, core: "white", size: 1 });
      shell(0.8, 0.8, 0.26, { kind: "peony", colour: other, core: "white", size: 1 });
      shell(1.7, 0.14, 0.16, { kind: "willow", colour: "gold", size: 1.25 });
      shell(2, 0.86, 0.14, { kind: "willow", colour: "gold", size: 1.25 });
      shell(3, 0.3, 0.6, { kind: "ring", colour: "ice", core: "red", size: 0.9 });
      shell(3.3, 0.7, 0.62, { kind: "ring", colour: "white", core: house, size: 0.9 });
      shell(4, 0.5, 0.14, { kind: "mark", colour: house, size: 1.3 });
      after(5, () => show(1.2));
      for (const [i, x] of [0.12, 0.88, 0.3, 0.7, 0.5].entries())
        shell(12.4 + i * 0.16, x, 0.16 + 0.1 * (i % 3), {
          kind: i % 2 ? "peony" : "willow",
          colour: i % 2 ? house : "gold",
          core: "white",
          size: 1.35,
        });
    },
    at(x, y) {
      if (y < water - 30) launch(x, y, anyShell(1), 0.75);
    },
    stop() {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      document.removeEventListener("visibilitychange", play);
      score = [];
    },
  };
}
