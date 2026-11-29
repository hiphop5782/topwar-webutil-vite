import { lazy } from "react";

// React.lazy always suspends once on first render, which would swap the prerendered HTML for the fallback.
// A page preloaded before the first render (see preloadRoute) renders synchronously instead.
export default function lazyPage(loader) {
    let Loaded = null;
    let pending = null;
    const preload = () => pending ||= loader().then(module => { Loaded = module.default; return module; }, error => { pending = null; throw error; });
    const Lazy = lazy(preload);
    function Page(props) {
        return Loaded ? <Loaded {...props} /> : <Lazy {...props} />;
    }
    Page.preload = preload;
    return Page;
}
