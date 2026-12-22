// The light/dark switch as a drop of water: it lands on the pressed button,
// pulls back a little, then the new theme spreads from there to the farthest
// corner behind a soft edge (the mask lives in globals.css). Built on view
// transitions; without them the colours simply fade, and with "reduce
// motion" the switch is instant.

const DURATION_MS = 1000;
/** The mask is fully opaque up to this share of its radius. */
const SOLID = 0.55;

let running: ViewTransition | null = null;

export function switchThemeFrom(origin: Element | null, apply: () => void) {
  const root = document.documentElement;
  if (
    document.hidden ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    apply();
    return;
  }
  if (!origin || typeof document.startViewTransition !== "function") {
    root.classList.add("theme-fade");
    apply();
    window.setTimeout(() => root.classList.remove("theme-fade"), 400);
    return;
  }

  const box = origin.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const drop = box.height / 2;
  const reach =
    Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    ) /
      SOLID +
    8;

  root.style.setProperty("--dx", `${x}px`);
  root.style.setProperty("--dy", `${y}px`);
  root.classList.add("drop");
  const transition = document.startViewTransition(apply);
  running = transition;

  transition.ready
    .then(() => {
      root.animate(
        [
          { "--dr": "0px", offset: 0, easing: "ease-out" },
          { "--dr": `${drop * 2.6}px`, offset: 0.18, easing: "ease-in-out" },
          {
            "--dr": `${drop * 1.8}px`,
            offset: 0.3,
            easing: "cubic-bezier(.55,.08,.7,.75)",
          },
          { "--dr": `${reach}px`, offset: 1 },
        ] as Keyframe[],
        {
          duration: DURATION_MS,
          fill: "both",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    // A second press skips the first transition; its `ready` then rejects.
    .catch(() => undefined);

  // Whatever happens to the animation, the page is handed back.
  const guard = window.setTimeout(
    () => transition.skipTransition(),
    DURATION_MS + 700,
  );
  transition.finished
    .catch(() => undefined)
    .then(() => {
      window.clearTimeout(guard);
      if (running !== transition) return;
      running = null;
      root.classList.remove("drop");
    });
}
