import ScreenErrorBoundary from './components/error/ScreenErrorBoundary'
import { createRoot } from 'react-dom/client'
import 'pretendard/dist/web/static/pretendard.css';
import './index.css'
import App from './App.jsx'
import { HelmetProvider } from "react-helmet-async";
import { preloadRoute } from "./components/appRoutes";

const render = () => createRoot(document.getElementById('root')).render(
  // <StrictMode>
    <HelmetProvider>
      <ScreenErrorBoundary><App /></ScreenErrorBoundary>
    </HelmetProvider>
  // </StrictMode>,
)

// The prerendered HTML stays on screen until the current page's chunk arrives, so the first render
// replaces it with identical content instead of a loading placeholder. A failed chunk falls back to Suspense.
preloadRoute(window.location.pathname).catch(() => {}).finally(render);
