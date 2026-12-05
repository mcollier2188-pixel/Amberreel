import { Cloud, CloudOff, FolderOpen, Loader2, LogOut } from "lucide-react";
import { PWAInstallButton } from "./PWAInstallButton";

interface CloudSyncBarProps {
  userDisplayName: string | null;
  userEmail: string | null;
  syncStatus: "signed-out" | "syncing" | "synced" | "error";
  hasDriveToken: boolean;
  syncedTrackCount: number;
  playlistCount: number;
  isSigningIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

function GoogleLogoSvg() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="h-4 w-4 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

export function CloudSyncBar({
  userDisplayName,
  userEmail,
  syncStatus,
  hasDriveToken,
  syncedTrackCount,
  playlistCount,
  isSigningIn,
  onSignIn,
  onSignOut,
}: CloudSyncBarProps) {
  return (
    <section
      aria-label="Cloud Account Sync and Google Drive"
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
            <span className={hasDriveToken ? "text-[#F0AE52]" : "text-[#9A9286]"}>
              {hasDriveToken ? "Google Picker Ready" : "Drive Picker Paused"}
            </span>
            <span aria-hidden="true" className="text-[#9A9286]/50">
              ·
            </span>
            <span className="font-mono text-[#9A9286] tabular-nums">
              {syncedTrackCount} recipes · {playlistCount} playlists
            </span>
            <span aria-hidden="true" className="text-[#9A9286]/50">
              ·
            </span>
            <span className="text-[#F0AE52]">Private Mode</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <PWAInstallButton />

            {!hasDriveToken && (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={onSignIn}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E59A3C]/45 bg-[#E59A3C]/12 px-3 text-xs font-semibold text-[#F0AE52] transition-colors hover:bg-[#E59A3C]/20 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {isSigningIn ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isSigningIn ? "Connecting..." : "Connect Google Drive"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#F3EFE8]/[0.1] bg-[#23211E] px-3 text-xs font-medium text-[#9A9286] transition-colors hover:text-[#F3EFE8] whitespace-nowrap cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Lock Studio</span>
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-2.5 text-xs">
            <Cloud className="h-4 w-4 shrink-0 text-[#E59A3C]" aria-hidden="true" />
            <span className="text-[#F3EFE8] font-medium">Cloud Sync &amp; Google Drive</span>
            <span aria-hidden="true" className="hidden sm:inline text-[#9A9286]/50">
              ·
            </span>
            <span className="hidden sm:inline text-[#9A9286]">
              Sign in with Google to sync recipes across devices and browse scene photos or audio with Google Picker.
            </span>
          </div>

          <button
            type="button"
            disabled={isSigningIn}
            onClick={onSignIn}
            className="inline-flex h-9 items-center gap-2.5 rounded-lg border border-[#DADCE0] bg-white px-3.5 text-xs font-medium text-[#1F1F1F] shadow-sm transition-colors hover:bg-[#F7F8F8] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E59A3C]"
          >
            {isSigningIn ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#4285F4]" aria-hidden="true" />
            ) : (
              <GoogleLogoSvg />
            )}
            <span>{isSigningIn ? "Signing in..." : "Sign in with Google"}</span>
          </button>
        </>
      )}
    </section>
  );
}
