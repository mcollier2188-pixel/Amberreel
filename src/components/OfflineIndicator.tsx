import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-4 z-40 flex items-center gap-2 rounded-lg border border-[#E59A3C]/50 bg-[#1A1917]/95 px-3.5 py-2 text-xs font-medium text-[#F0AE52] shadow-xl backdrop-blur-md"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Offline Mode · Local tapes, foley &amp; binaural DSP ready</span>
    </div>
  );
}
