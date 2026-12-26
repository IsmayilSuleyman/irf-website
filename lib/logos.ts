// Company logos come from Parqet's public logo CDN, by ticker. Client- and
// server-safe: the rows load them straight from the CDN, the studio fetches
// them server-side (a poster can't draw a picture from a host that grants
// no cross-origin use, and this one doesn't).

export const LOGO_BASE_URL = "https://assets.parqet.com/logos/symbol";

/** The CDN url for a sheet symbol, or null when the symbol can't be one. */
export function holdingLogoUrl(symbol: string): string | null {
  // "BATS:DRAM" → DRAM; "BRK.B" → BRK-B (the CDN's spelling).
  const clean = symbol
    .trim()
    .toUpperCase()
    .replace(/^[A-Z]+:/, "")
    .replace(/\./g, "-");
  if (!/^[A-Z0-9-]{1,10}$/.test(clean)) return null;
  return `${LOGO_BASE_URL}/${clean}?format=png`;
}
