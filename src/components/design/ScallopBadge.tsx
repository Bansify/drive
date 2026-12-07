import type { ReactNode } from "react";
import { PASTELS, SCALLOP_PATH, SCALLOP_PATH_WATERMARK, type PastelKey } from "./pastels";

/** Scalloped organic badge from the Bansify design system (apps/drive screens). */
export function ScallopBadge({
  pastel,
  size = 40,
  icon,
  children,
  className = "",
}: {
  pastel?: PastelKey;
  size?: number;
  /** Material Symbols icon name, e.g. "folder" */
  icon?: string;
  children?: ReactNode;
  className?: string;
}) {
  const colors =
    pastel === "primary"
      ? { bg: "var(--bansify-primary-container)", fg: "var(--bansify-on-primary-container)" }
      : PASTELS[pastel ?? "cyan"];
  const iconSize = Math.max(16, Math.round(size * 0.44));
  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full">
        <path d={SCALLOP_PATH} fill={colors.bg} />
      </svg>
      <span className="relative z-10 flex items-center justify-center" style={{ color: colors.fg }}>
        {icon ? (
          <span className="material-symbols-outlined" style={{ fontSize: iconSize }}>{icon}</span>
        ) : (
          children
        )}
      </span>
    </span>
  );
}

/** Subtle scalloped corner watermark used on Drive screens. */
export function ScallopWatermark({ className = "bd-watermark" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" className={className}>
      <path fill="currentColor" d={SCALLOP_PATH_WATERMARK} />
    </svg>
  );
}
