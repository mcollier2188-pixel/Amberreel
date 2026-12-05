import { useState } from "react";
import { Download, Share, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E59A3C]/45 bg-[#E59A3C]/12 px-3 text-xs font-semibold text-[#F0AE52] transition-colors hover:bg-[#E59A3C]/22 whitespace-nowrap cursor-pointer"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E59A3C]/45 bg-[#E59A3C]/12 px-3 text-xs font-semibold text-[#F0AE52] transition-colors hover:bg-[#E59A3C]/22 whitespace-nowrap cursor-pointer"
        >
          <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add to Phone</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install AmberReel on iOS"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-xl border border-[#F3EFE8]/[0.12] bg-[#1A1917] p-6 text-[#F3EFE8] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-base font-semibold">Install on iPhone / iPad</h3>
                <button
                  type="button"
                  aria-label="Close install instructions"
                  onClick={() => setShowIOSGuide(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9A9286] hover:bg-[#23211E] hover:text-[#F3EFE8] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-xs text-[#9A9286] leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono text-[#E59A3C]">1.</span>
                  <span>
                    Tap the <strong className="text-[#F3EFE8] inline-flex items-center gap-1">Share <Share className="h-3 w-3 inline text-[#E59A3C]" /></strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-[#E59A3C]">2.</span>
                  <span>
                    Scroll down and tap <strong className="text-[#F3EFE8]">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono text-[#E59A3C]">3.</span>
                  <span>
                    Launch <strong className="text-[#F3EFE8]">AmberReel</strong> from your home screen for standalone playback &amp; lock-screen controls.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full h-10 rounded-lg bg-[#E59A3C] text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
