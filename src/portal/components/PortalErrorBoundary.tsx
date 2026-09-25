import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Link } from 'react-router'

type Props = { children: ReactNode }
type State = { hasError: boolean }

export class PortalErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) console.error(error, info.componentStack)
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div className="portal-state portal-state-error" role="alert">
        <h1>This workspace view could not be shown</h1>
        <p>Something went wrong while rendering the portal. Return to the dashboard and try again.</p>
        <Link className="button button-small" to="/portal">
          Back to dashboard
        </Link>
      </div>
    )
  }
}
