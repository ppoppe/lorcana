import { Component } from "react";
import type { ReactNode } from "react";

/** Instead of a blank screen: say something went wrong and offer a way out. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error): { error: Error } { return { error }; }
  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="screen">
        <h1>Something went wrong</h1>
        <p>{this.state.error.message}</p>
        <button className="bigbtn" onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }
}
