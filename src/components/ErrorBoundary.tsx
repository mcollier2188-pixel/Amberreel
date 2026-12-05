import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: "",
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || "Unexpected studio error occurred.",
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("AmberReel ErrorBoundary caught:", error, info);
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#121110] p-6 text-[#F3EFE8]">
          <div className="w-full max-w-md rounded-xl border border-[#F3EFE8]/[0.1] bg-[#1A1917] p-6">
            <div className="flex items-center gap-2.5 text-[#F0AE52]">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              <h1 className="font-display text-lg font-semibold text-[#F3EFE8]">Studio Interrupted</h1>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-[#9A9286]">
              AmberReel encountered an unexpected error while syncing or rendering audio. Your locally saved tapes remain safe in browser storage.
            </p>
            <div className="mt-4 rounded-lg border border-[#F3EFE8]/[0.07] bg-[#0C0B0A] p-3 font-mono text-[11px] text-[#F5B5B5] break-words">
              {this.state.message.slice(0, 260)}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#E59A3C] px-4 text-xs font-semibold text-[#121110] hover:bg-[#F0AE52] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reload Studio</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
