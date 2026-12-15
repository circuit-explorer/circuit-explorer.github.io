import React from 'react'

interface State { hasError: boolean; error?: Error }

export class ErrorBoundary extends React.Component<React.PropsWithChildren<Record<string, unknown>>, State> {
  constructor(props: React.PropsWithChildren<Record<string, unknown>>) {
    super(props)
    this.state = { hasError: false }
    this.reset = this.reset.bind(this)
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught', error, info)
  }

  reset() {
    this.setState({ hasError: false, error: undefined })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm">
          <div className="flex items-start gap-3">
            <div className="text-rose-600 font-semibold">Component error</div>
            <div className="text-slate-600">An unexpected error occurred in this panel.</div>
          </div>
          <div className="mt-3">
            <button onClick={this.reset} className="px-3 py-1 rounded bg-rose-600 text-white">Retry</button>
          </div>
        </div>
      )
    }
    return this.props.children as React.ReactElement
  }
}

export default ErrorBoundary
