"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { Component, type ReactNode } from "react";
import { useSeason } from "@/components/season/useSeason";

// Where the New Year season enters the site: three slots, empty for eleven
// months. What they show is downloaded only while the season is on (15
// December – 10 January, see lib/season.ts), so the rest of the year pays for
// nothing but these few lines.

export type SeasonTone = "fund" | "bank";

const Winter = dynamic(() => import("@/components/season/Winter"), {
  ssr: false,
});
const Garland = dynamic(() => import("@/components/season/Garland"), {
  ssr: false,
});
const Countdown = dynamic(() => import("@/components/season/Countdown"), {
  ssr: false,
});

/** Decoration must never cost the page: a piece that fails, or whose download
 *  does not arrive, simply is not there. */
class Harmless extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The snow, once in the root layout. Not over the poster studio: that is a
 *  drawing table, and what lies on it has to be seen as it will print. */
export function SeasonSnow() {
  const season = useSeason();
  const pathname = usePathname();
  if (!season || pathname.startsWith("/studio")) return null;
  return (
    <Harmless>
      <Winter />
    </Harmless>
  );
}

/** The string of lights along the lower edge of a header. The header must be
 *  positioned; the lights hang below it and take no room. */
export function SeasonLights({ tone }: { tone: SeasonTone }) {
  if (!useSeason()) return null;
  return (
    <Harmless>
      <Garland tone={tone} />
    </Harmless>
  );
}

/** The countdown in the free middle of a header row. */
export function SeasonCountdown({ tone }: { tone: SeasonTone }) {
  const season = useSeason();
  if (!season) return null;
  return (
    <Harmless>
      <Countdown tone={tone} season={season} />
    </Harmless>
  );
}
