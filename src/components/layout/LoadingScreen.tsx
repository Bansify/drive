import { ScallopBadge, ScallopWatermark } from "../design/ScallopBadge";

interface LoadingScreenProps {
  message?: string;
  subtext?: string;
}

/**
 * Boot splash — the design system's loading state (apps/drive screens):
 * scalloped cloud badge, headline typography, tonal canvas with watermark.
 */
export function LoadingScreen({ message = "Bansify Drive", subtext }: LoadingScreenProps) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 animate-fade-in relative overflow-hidden bd-canvas">
      <ScallopWatermark />

      <ScallopBadge pastel="cyan" size={96} icon="cloud_done" className="animate-pulse-slow" />

      <div className="text-center flex flex-col items-center gap-2 relative z-10 select-none px-6">
        <p className="bd-font-headline text-[22px] leading-7 font-medium text-[var(--bansify-on-surface)]">
          {message}
        </p>
        {subtext && (
          <p className="bd-font-mono text-[12px] text-[var(--bansify-on-surface-variant)]">
            {subtext}
          </p>
        )}
        <div className="bd-progress h-1.5 w-40 mt-1" role="progressbar" aria-label="Loading">
          <div className="bd-progress-fill animate-progress-indeterminate" style={{ width: "35%" }} />
        </div>
      </div>
    </div>
  );
}
