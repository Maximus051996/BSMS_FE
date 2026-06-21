import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import ErrorBoundary from './components/ErrorBoundary'

// Global async error sinks — keep them quiet but logged.
// React's ErrorBoundary catches render errors only, so anything thrown from
// a Promise chain or event handler lands here.
window.addEventListener('unhandledrejection', (event) => {
  // eslint-disable-next-line no-console
  console.error('Unhandled promise rejection:', event.reason);
});
window.addEventListener('error', (event) => {
  // eslint-disable-next-line no-console
  console.error('Uncaught error:', event.error ?? event.message);
});

// React.StrictMode intentionally double-invokes effects in development to
// surface side-effect bugs. We rely on `AbortController` + `alive` flags
// for that already, and the double-mount makes every paginated list page
// fire two GETs on first render — visible noise + wasted BE work. Drop
// StrictMode here; production builds never use it anyway.
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
)
