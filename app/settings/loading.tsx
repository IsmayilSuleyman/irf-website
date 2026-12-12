import { Bone, CardBones, HeaderBones } from "@/components/Skeleton";

// Shown instantly while the settings page reads its figures from Supabase.
export default function SettingsLoading() {
  return (
    <main className="px-6 pb-24">
      <HeaderBones />
      <div className="mx-auto flex max-w-5xl flex-col gap-10">
        <div className="flex flex-col gap-3">
          <Bone className="h-9 w-56" />
          <Bone className="h-3 w-full max-w-xl" />
          <Bone className="h-3 w-3/4 max-w-md" />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <CardBones rows={2} />
          <CardBones rows={2} />
        </div>
        <CardBones rows={3} />
        <CardBones rows={5} />
        <CardBones rows={5} />
      </div>
    </main>
  );
}
