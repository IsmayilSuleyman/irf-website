import { PageLoader } from "@/components/PageLoader";

// Shown instantly while the dashboard's Google Sheets + Supabase fetches run.
export default function DashboardLoading() {
  return <PageLoader />;
}
