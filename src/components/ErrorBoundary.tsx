import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0b1117] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#131c26] border border-slate-700/70 rounded-xl p-6 space-y-4">
            <h1 className="font-display text-2xl font-semibold text-white">Something went wrong</h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              The application encountered an unexpected error while syncing data. Reload the page to continue.
            </p>
            <pre className="text-xs font-mono-nums text-rose-300 bg-black/40 border border-slate-800 rounded-lg p-3 overflow-auto max-h-40">
              {this.state.errorMessage}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-sm hover:bg-amber-400 transition-colors cursor-pointer"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
