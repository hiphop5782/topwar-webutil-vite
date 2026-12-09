// Custom events go to the gtag property loaded in index.html (G-ZGZ1GRHTM9), the one linked to AdSense.
export function trackAnalyticsEvent(name, parameters = {}) {
    if (typeof window === "undefined" || typeof window.gtag !== "function") return;
    if (navigator.webdriver || window.__PRERENDER_INJECTED?.building === true) return;
    try {
        window.gtag("event", name, parameters);
    } catch (error) {
        if (import.meta.env.DEV) console.debug("Analytics event skipped", name, error);
    }
}
