import { PageLoader } from "@/components/PageLoader";

// Shown instantly while the market state loads from Supabase + Sheets.
export default function MarketLoading() {
  return <PageLoader />;
}
