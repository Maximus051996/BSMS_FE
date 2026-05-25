import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: React.ReactNode;
  /** Custom fallback. If omitted, a friendly default is rendered. */
  fallback?: (props: { error: Error; reset: () => void }) => React.ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Top-level safety net for render-time exceptions.
 *
 * React doesn't unwind from runtime errors during render — without a boundary
 * the entire tree unmounts and the user sees a white screen. This component
 * catches the error, logs it, and renders a small recovery UI.
 *
 * It does NOT catch async errors thrown outside render (network errors,
 * setTimeout callbacks, event handlers). For those, our service layer throws
 * `ApiError` and pages render `error` from `usePagedResource` instead.
 */
export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error('Render error:', error, info);
  }

  reset = () => {
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    if (this.props.fallback) {
      return this.props.fallback({ error, reset: this.reset });
    }

    return (
      <div
        role="alert"
        style={{
          maxWidth: 520,
          margin: '64px auto',
          padding: 28,
          background: '#fff',
          border: '1px solid #fde68a',
          borderRadius: 14,
          boxShadow: '0 12px 32px rgba(0,0,0,0.08)',
          fontFamily: 'inherit',
          color: '#1f2937',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: 56,
            height: 56,
            margin: '0 auto 14px',
            borderRadius: '50%',
            background: '#fef3c7',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#b45309',
          }}
        >
          <AlertTriangle size={28} />
        </div>
        <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>Something broke</h2>
        <p style={{ margin: '0 0 18px', color: '#6b7280', fontSize: 13.5 }}>
          {error.message || 'An unexpected error occurred while rendering this page.'}
        </p>
        <button
          type="button"
          onClick={this.reset}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 18px',
            background: 'linear-gradient(135deg, #ffd166, #e8a830)',
            color: '#fff',
            border: 'none',
            borderRadius: 10,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          <RotateCcw size={16} /> Try again
        </button>
      </div>
    );
  }
}

export default ErrorBoundary;
