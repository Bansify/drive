import React, { forwardRef, useState } from "react";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  icon?: React.ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, icon, className = "", onFocus, onBlur, ...props }, ref) => {
    const [focused, setFocused] = useState(false);

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            className={`block text-xs font-medium tracking-wide select-none transition-colors duration-200 ${
              focused
                ? "text-[var(--bansify-primary)]"
                : "text-[var(--bansify-on-surface-variant)]"
            }`}
          >
            {label}
          </label>
        )}
        <div className="relative">
          {icon && (
            <div className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--bansify-on-surface-variant)] flex items-center justify-center pointer-events-none select-none">
              {icon}
            </div>
          )}
          <input
            ref={ref}
            className={`w-full bg-[var(--bansify-surface-container-lowest)] border rounded-xl px-4 py-3 text-sm text-[var(--bansify-on-surface)] placeholder:text-[var(--bansify-outline)] focus:outline-none transition-all duration-200 ${
              focused
                ? "border-[var(--bansify-primary)] ring-2 ring-[var(--bansify-primary)]/20"
                : "border-[var(--bansify-outline-variant)]"
            } ${icon ? "pl-11" : ""} ${
              error ? "border-red-500 focus:border-red-500 focus:ring-red-500/20" : ""
            } ${className}`}
            onFocus={(e) => {
              setFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              onBlur?.(e);
            }}
            {...props}
          />
        </div>
        {error && (
          <p className="text-xs text-[var(--bansify-error)] font-medium mt-1 animate-spring-slide-up select-none">
            {error}
          </p>
        )}
      </div>
    );
  }
);

Input.displayName = "Input";
