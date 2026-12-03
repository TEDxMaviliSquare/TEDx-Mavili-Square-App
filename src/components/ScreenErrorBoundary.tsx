import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

interface ScreenErrorBoundaryProps {
  screenName?: string;
  children: React.ReactNode;
}

interface ScreenErrorBoundaryState {
  hasError: boolean;
  message: string | null;
}

export class ScreenErrorBoundary extends React.Component<
  ScreenErrorBoundaryProps,
  ScreenErrorBoundaryState
> {
  constructor(props: ScreenErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: null };
  }

  static getDerivedStateFromError(error: Error): ScreenErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(`[ScreenErrorBoundary:${this.props.screenName || 'Screen'}]`, error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: null });
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="px-4 py-12 max-w-md mx-auto">
          <div className="glass-card rounded-3xl p-6 text-center space-y-3 border border-red-500/30">
            <AlertCircle className="w-8 h-8 text-brand-accent mx-auto" />
            <h2 className="text-base font-bold text-white">
              Unable to load {this.props.screenName || 'this view'}
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {this.state.message || 'Something went wrong while rendering this screen.'}
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-accent hover:bg-brand-accent-hover text-white text-xs font-bold transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Try Again
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
