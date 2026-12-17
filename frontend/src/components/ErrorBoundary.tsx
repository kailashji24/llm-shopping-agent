import { Component } from "react";
import type { ReactNode } from "react";

export class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <main className="recovery-screen">
          <h1>Let’s get you back to shopping.</h1>
          <p>
            The page encountered a problem. Reload to reconnect with your saved
            session.
          </p>
          <button
            className="button button-primary"
            onClick={() => window.location.reload()}
          >
            Reload page
          </button>
          <p>Demo: fictional products, mock payments</p>
        </main>
      );
    return this.props.children;
  }
}
