import { Cloud, CloudOff, Loader2, LogIn, LogOut } from "lucide-react";

interface CloudSyncBarProps {
  userDisplayName: string | null;
  userEmail: string | null;
  syncStatus: "signed-out" | "syncing" | "synced" | "error";
  syncedTrackCount: number;
  playlistCount: number;
  isSigningIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function CloudSyncBar({
  userDisplayName,
  userEmail,
  syncStatus,
  syncedTrackCount,
  playlistCount,
  isSigningIn,
  onSignIn,
  onSignOut,
}: CloudSyncBarProps) {
  return (
    <section
      aria-label="Cloud Account Sync"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F3EFE8]/[0.08] bg-[#1A1917] px-5 py-3.5"
    >
      {userDisplayName ? (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#F3EFE8]">
              {syncStatus === "syncing" ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#E59A3C]" aria-hidden="true" />
              ) : syncStatus === "error" ? (
                <CloudOff className="h-4 w-4 text-[#D65A5A]" aria-hidden="true" />
              ) : (
                <Cloud className="h-4 w-4 text-[#5FA67A]" aria-hidden="true" />
              )}
              <span>{userDisplayName}</span>
            </span>
            {userEmail && <span className="text-[#9A9286]">{userEmail}</span>}
            <span aria-hidden="true" className="text-[#9A9286]/50">
              ·
            </span>
            <span className={syncStatus === "error" ? "text-[#F5B5B5]" : "text-[#5FA67A]"}>
              {syncStatus === "syncing"
                ? "Syncing cloud library..."
                : syncStatus === "error"
                  ? "Sync attention needed"
                  : "Cloud Synced"}
            </span>
            <span aria-hidden="true" className="text-[#9A9286]/50">
              ·
            </span>
            <span className="font-mono text-[#9A9286] tabular-nums">
              {syncedTrackCount} recipes · {playlistCount} playlists
            </span>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#23211E] px-3 text-xs font-medium text-[#9A9286] transition-colors hover:text-[#F3EFE8] whitespace-nowrap cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </>
      ) : (
        <>
          <div className="flex items-center gap-2.5 text-xs">
            <Cloud className="h-4 w-4 shrink-0 text-[#E59A3C]" aria-hidden="true" />
            <span className="text-[#F3EFE8] font-medium">Cloud Library Sync</span>
            <span aria-hidden="true" className="hidden sm:inline text-[#9A9286]/50">
              ·
            </span>
            <span className="hidden sm:inline text-[#9A9286]">
              Sign in with Google to sync track recipes, mastering EQ, playlists, and focus stats across devices.
            </span>
          </div>

          <button
            type="button"
            disabled={isSigningIn}
            onClick={onSignIn}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E59A3C]/45 bg-[#E59A3C]/12 px-3 text-xs font-semibold text-[#F0AE52] transition-colors hover:bg-[#E59A3C]/20 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {isSigningIn ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isSigningIn ? "Signing in..." : "Sign in with Google"}</span>
          </button>
        </>
      )}
    </section>
  );
}
