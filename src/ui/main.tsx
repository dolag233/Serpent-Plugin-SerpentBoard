import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import { hostBridge } from './bridge';
import { resolveLocale, translate } from './i18n';
import './styles.css';
import './interaction.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class BoardErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error),
    };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[SerpentBoard] Render error caught by boundary:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      const locale = resolveLocale();
      return (
        <div className="sb-error-boundary">
          <div className="sb-error-card">
            <div className="sb-error-title">{translate(locale, 'boardRenderError')}</div>
            {this.state.message && <div className="sb-error-msg">{this.state.message}</div>}
            <button
              className="sb-primary-btn"
              onClick={() => this.setState({ hasError: false, message: '' })}
              type="button"
            >
              {translate(locale, 'reloadBoard')}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

hostBridge.init();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BoardErrorBoundary>
      <App />
    </BoardErrorBoundary>
  </StrictMode>,
);
