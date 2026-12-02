import ScreenErrorBoundary from './components/error/ScreenErrorBoundary'
import { createRoot } from 'react-dom/client'
import 'pretendard/dist/web/static/pretendard.css';
import './index.css'
import App from './App.jsx'
import { HelmetProvider } from "react-helmet-async";
import { preloadRoute } from "./components/appRoutes";
import { i18nReady } from "./i18n";

const render = () => createRoot(document.getElementById('root')).render(
  // <StrictMode>
    <HelmetProvider>
      <ScreenErrorBoundary><App /></ScreenErrorBoundary>
    </HelmetProvider>
  // </StrictMode>,
)

// The prerendered HTML stays on screen until the current page's chunk arrives, so the first render
// replaces it with identical content instead of a loading placeholder. A failed chunk falls back to Suspense.
// The current language's translations are fetched in parallel for the same reason.
Promise.allSettled([preloadRoute(window.location.pathname), i18nReady]).then(render);
