import "bootswatch/dist/litera/bootstrap.min.css";
import "bootstrap/dist/js/bootstrap.esm.js";

import "./App.css";
import "./i18n";

import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter } from "react-router-dom";

import LanguageRouter from "@src/components/LanguageRouter";

// The chatbot (prompt, action registry, data query code) is not needed for the first paint.
const Chatbot = lazy(() => import("@src/components/ai/Chatbot"));

function useIdle() {
    const [idle, setIdle] = useState(false);
    useEffect(() => {
        const done = () => setIdle(true);
        if ("requestIdleCallback" in window) {
            const id = window.requestIdleCallback(done, { timeout: 3000 });
            return () => window.cancelIdleCallback(id);
        }
        const id = setTimeout(done, 1500);
        return () => clearTimeout(id);
    }, []);
    return idle;
}

function App() {
    const idle = useIdle();
    return (
        <BrowserRouter
            future={{
                v7_startTransition: true,
                v7_relativeSplatPath: true,
            }}
        >
            <LanguageRouter />
            {idle && <Suspense fallback={null}><Chatbot /></Suspense>}
        </BrowserRouter>
    );
}

export default App;
