import { AlertCircle, Loader2, Lock, LogOut, ShieldAlert } from "lucide-react";

interface PrivateStudioGateProps {
  authReady: boolean;
  signedInEmail: string | null;
  isUnauthorizedUser: boolean;
  isSigningIn: boolean;
  errorMessage: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

function GoogleMarkSvg() {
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

export function PrivateStudioGate({
  authReady,
  signedInEmail,
  isUnauthorizedUser,
  isSigningIn,
  errorMessage,
  onSignIn,
  onSignOut,
}: PrivateStudioGateProps) {
  return (
    <div className="min-h-screen bg-[#121110] text-[#F3EFE8] flex flex-col justify-between px-4 py-8 sm:px-6">
      {/* Minimal wordmark header */}
      <header className="mx-auto w-full max-w-[1440px]">
        <span className="font-display text-lg font-semibold tracking-tight text-[#F3EFE8]">
          AmberReel
        </span>
      </header>

      {/* Center Private Access Console */}
      <main className="mx-auto my-auto w-full max-w-md py-12">
        <section
          aria-label="Private studio access"
          className="rounded-xl border border-[#F3EFE8]/[0.09] bg-[#1A1917] p-6 sm:p-8"
        >
          {!authReady ? (
            <div className="flex flex-col items-center py-8 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#E59A3C]" aria-hidden="true" />
              <p className="mt-4 text-sm font-medium text-[#F3EFE8]">Checking private studio access…</p>
              <p className="mt-1 text-xs text-[#9A9286]">Verifying your Google account session</p>
            </div>
          ) : isUnauthorizedUser ? (
            <div>
              <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#D65A5A]/40 bg-[#D65A5A]/12 text-[#F5B5B5]">
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              </div>

              <h1 className="mt-5 font-display text-xl font-semibold text-[#F3EFE8]">
                Private Studio Access Restricted
              </h1>

              <p className="mt-2 text-sm leading-relaxed text-[#9A9286]">
                This AmberReel studio is locked for personal use by its owner.
                {signedInEmail ? (
                  <>
                    {" "}
                    You are currently signed in as{" "}
                    <span className="font-medium text-[#F3EFE8]">{signedInEmail}</span>, which is not
                    authorized to access this workspace.
                  </>
                ) : null}
              </p>

              <div className="mt-6 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#E59A3C] px-4 text-sm font-semibold text-[#121110] transition-colors hover:bg-[#F0AE52] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E59A3C] whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Sign Out &amp; Switch Account</span>
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#E59A3C]/40 bg-[#E59A3C]/12 text-[#F0AE52]">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </div>

              <h1 className="mt-5 font-display text-xl font-semibold text-[#F3EFE8]">
                Private Studio
              </h1>

              <p className="mt-2 text-sm leading-relaxed text-[#9A9286]">
                AmberReel is locked to your personal Google account. Sign in to unlock your analog mastering
                deck, saved tapes, Stream Hub, and Google Drive library.
              </p>

              {errorMessage && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#D65A5A]/45 bg-[#D65A5A]/12 px-3.5 py-3 text-xs text-[#F5B5B5]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D65A5A]" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="mt-6">
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={onSignIn}
                  className="inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-lg border border-[#DADCE0] bg-white px-4 text-sm font-semibold text-[#1F1F1F] transition-colors hover:bg-[#F7F8F8] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E59A3C] whitespace-nowrap cursor-pointer"
                >
                  {isSigningIn ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#4285F4]" aria-hidden="true" />
                  ) : (
                    <GoogleMarkSvg />
                  )}
                  <span>{isSigningIn ? "Signing in..." : "Sign in with Google"}</span>
                </button>
              </div>

              <p className="mt-5 border-t border-[#F3EFE8]/[0.07] pt-4 text-xs text-[#9A9286]">
                Owner-only access · Cloud library, AI generation, and stream APIs require verified owner sign-in.
              </p>
            </div>
          )}
        </section>
      </main>

      <footer className="mx-auto w-full max-w-[1440px] text-xs text-[#9A9286]">
        AmberReel Private Studio
      </footer>
    </div>
  );
}
