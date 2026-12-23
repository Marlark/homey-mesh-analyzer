import { Component } from 'react';

/** Shows an error as text, so a failure never leaves a blank page. */
export default class ErrorBoundary extends Component {

  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="p-4 text-sm">
        <p className="font-medium">Mesh Analyzer could not show this page.</p>
        <p className="mt-2">Please send this text to the developer:</p>
        <pre className="mt-2 whitespace-pre-wrap rounded border border-slate-300 p-2 text-xs">
          {String(error?.stack || error?.message || error)}
        </pre>
      </div>
    );
  }

}
