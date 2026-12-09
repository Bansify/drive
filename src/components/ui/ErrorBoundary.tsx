import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : String(error || "Unexpected error");
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error("[ErrorBoundary] Caught UI error:", error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: "" });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="w-full h-full min-h-[240px] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl border border-[var(--bansify-outline-variant)]/40 bg-[var(--bansify-surface-container-low)] p-6 text-center space-y-4 shadow-xl">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-[var(--bansify-error-container,#93000a)]/20 text-[var(--bansify-error,#ba1a1a)] flex items-center justify-center">
            <span className="material-symbols-outlined icon-lg">error</span>
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[var(--bansify-on-surface)]">
              {this.props.fallbackTitle || "Something went wrong"}
            </h2>
            <p className="text-xs text-[var(--bansify-on-surface-variant)] break-words">
              {this.state.message || "An unexpected rendering error occurred."}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={this.handleReset}
              className="bd-pill bd-pill-cyan px-5 py-2 text-xs font-semibold cursor-pointer"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="bd-pill bd-pill-ghost px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Reload app
            </button>
          </div>
        </div>
      </div>
    );
  }
}
