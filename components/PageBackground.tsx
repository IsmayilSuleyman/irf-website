/**
 * Fixed decorative layer behind every page: two soft green glows over the
 * body gradient (see `.page-glow` in globals.css). It replaced three huge
 * blurred circles that drifted forever: same mood, but nothing animates and
 * nothing is blurred, so it costs one static layer.
 */
export function PageBackground() {
  return (
    <div
      aria-hidden
      className="page-glow pointer-events-none fixed inset-0 -z-10"
    />
  );
}
