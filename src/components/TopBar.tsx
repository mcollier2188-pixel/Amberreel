import { Download, Plus } from "lucide-react";
import type { StudioView } from "../types/studio";

interface TopBarProps {
  activeView: StudioView;
  onChangeView: (view: StudioView) => void;
  trackCount: number;
  isRadioActive: boolean;
  hasActiveTrack: boolean;
  onPrimaryAction: () => void;
}

export function TopBar({
  activeView,
  onChangeView,
  trackCount,
  isRadioActive,
  hasActiveTrack,
  onPrimaryAction,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-16 border-b border-[#F3EFE8]/[0.08] bg-[#121110]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => onChangeView("studio")}
          className="font-display text-lg font-semibold tracking-tight text-[#F3EFE8] transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E59A3C] whitespace-nowrap shrink-0 cursor-pointer"
        >
          AmberReel
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="Primary studio navigation" className="flex items-center gap-6 sm:gap-8">
          <button
            type="button"
            onClick={() => onChangeView("studio")}
            className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E59A3C] ${
              activeView === "studio" ? "text-[#F3EFE8]" : "text-[#9A9286] hover:text-[#F3EFE8]"
            }`}
          >
            Studio
            {activeView === "studio" && (
              <span className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[#E59A3C]" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onChangeView("library")}
            className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E59A3C] ${
              activeView === "library" ? "text-[#F3EFE8]" : "text-[#9A9286] hover:text-[#F3EFE8]"
            }`}
          >
            <span>Library</span>
            {trackCount > 0 && (
              <span className="ml-1.5 font-mono text-xs text-[#9A9286] tabular-nums">{trackCount}</span>
            )}
            {activeView === "library" && (
              <span className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[#E59A3C]" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onChangeView("radio")}
            className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E59A3C] ${
              activeView === "radio"
                ? "text-[#F3EFE8]"
                : isRadioActive
                  ? "text-[#F0AE52]"
                  : "text-[#9A9286] hover:text-[#F3EFE8]"
            }`}
          >
            Radio
            {activeView === "radio" && (
              <span className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[#E59A3C]" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onChangeView("focus")}
            className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E59A3C] ${
              activeView === "focus" ? "text-[#F3EFE8]" : "text-[#9A9286] hover:text-[#F3EFE8]"
            }`}
          >
            Focus
            {activeView === "focus" && (
              <span className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[#E59A3C]" aria-hidden="true" />
            )}
          </button>
        </nav>

        {/* Zone 3: Single primary action */}
        <button
          type="button"
          onClick={onPrimaryAction}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#E59A3C] px-4 text-sm font-semibold text-[#121110] transition-colors hover:bg-[#F0AE52] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E59A3C] whitespace-nowrap shrink-0 cursor-pointer"
        >
          {hasActiveTrack ? (
            <>
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Export Studio</span>
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>New Loop</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
