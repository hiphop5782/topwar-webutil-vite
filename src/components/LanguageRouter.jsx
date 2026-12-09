import {
    Navigate,
    Route,
    Routes,
    useLocation,
    useParams,
} from "react-router-dom";
import {
    useEffect,
    useState,
} from "react";

import {
    Bounce,
    ToastContainer,
} from "react-toastify";

import { getRoutePolicy } from '@src/config/routePolicy';
import PageNotFound from './error/PageNotFound';
import Menu from "./Menu";
import MainContentView from "./MainContentView";

import i18n, {
    changeLanguage,
    defaultLng,
    i18nReady,
    supportedLngs,
} from "@src/i18n";

import Footer from "@src/components/template/Footer";


function WithLanguageRouter() {
    const { lang } = useParams();

    const [readyLanguage, setReadyLanguage] =
        useState(null);

    const isSupportedLanguage =
        typeof lang === "string" &&
        supportedLngs.includes(lang);


    /*
     * URL 언어를 i18next에 적용
     */
    useEffect(() => {
        if (!isSupportedLanguage) {
            return;
        }

        let cancelled = false;

        async function prepareLanguage() {
            try {
                console.log(
                    `[PRERENDER] 언어 준비 시작: ${lang}`
                );

                await i18nReady;

                console.log(
                    `[PRERENDER] i18n 초기화 완료`
                );

                if (i18n.language !== lang) {
                    await changeLanguage(lang);
                }

                if (cancelled) {
                    return;
                }

                document.documentElement.lang = lang;

                console.log(
                    `[PRERENDER] 언어 적용 완료: ${i18n.language}`
                );

                /*
                 * 이 state 변경으로 React가 한 번 더 렌더링됩니다.
                 */
                setReadyLanguage(lang);
            }
            catch (error) {
                console.error(
                    `[PRERENDER] 언어 적용 실패: ${lang}`,
                    error
                );
            }
        }

        prepareLanguage();

        return () => {
            cancelled = true;
        };

    }, [
        lang,
        isSupportedLanguage,
    ]);


    /*
     * readyLanguage가 DOM에 반영된 렌더링이 끝난 뒤
     * prerender-ready 전송
     */
    useEffect(() => {
        if (
            !isSupportedLanguage ||
            readyLanguage !== lang
        ) {
            return;
        }

        let frameId = 0;
        let settledFrames = 0;
        const dispatchPrerenderReady = () => {
            // A lazy page still loading would be captured as its placeholder; wait for the real screen.
            // Then wait two more frames: react-helmet writes <title>/canonical in an animation frame,
            // and a snapshot taken before that has no canonical (the sitemap build rejects it).
            if (document.querySelector("[data-route-loading]") || settledFrames < 2) {
                settledFrames = document.querySelector("[data-route-loading]") ? 0 : settledFrames + 1;
                frameId = window.requestAnimationFrame(dispatchPrerenderReady);
                return;
            }
            console.log(
                `[PRERENDER] READY 발생: ${window.location.pathname}`
            );

            document.dispatchEvent(
                new Event("prerender-ready")
            );
        };

        const normalizedPath =
            window.location.pathname.replace(/\/+$/, "");

        const isHomePage =
            normalizedPath === `/${lang}`;

        const isServerDirectory = normalizedPath === `/${lang}/information/data/servers`;
        const readyKey = isServerDirectory ? "serverDirectoryReady" : "homeStatisticsReady";
        const readyEvent = isServerDirectory ? "server-directory-ready" : "home-statistics-ready";

        const cancelFrame = () => window.cancelAnimationFrame(frameId);

        if (!isHomePage && !isServerDirectory) {
            dispatchPrerenderReady();
            return cancelFrame;
        }

        if (
            document.documentElement.dataset[readyKey] === "true"
        ) {
            dispatchPrerenderReady();
            return cancelFrame;
        }

        document.addEventListener(
            readyEvent,
            dispatchPrerenderReady,
            { once: true }
        );

        return () => {
            cancelFrame();
            document.removeEventListener(
                readyEvent,
                dispatchPrerenderReady
            );
        };

    }, [
        readyLanguage,
        lang,
        isSupportedLanguage,
    ]);


    if (!isSupportedLanguage) {
        return <WithoutLanguageRouter />;
    }


    return (
        <div className="container-fluid mt-5 pt-4">

            <Menu />

            <MainContentView />

            <Footer />

            <ToastContainer
                position="bottom-right"
                autoClose={5000}
                hideProgressBar
                theme="colored"
                transition={Bounce}
            />

        </div>
    );
}


function WithoutLanguageRouter() {
    const location = useLocation();

    const currentPath =
        location.pathname;

    const languagePattern =
        new RegExp(
            `^/(${supportedLngs.join("|")})(/|$)`
        );

    if (
        languagePattern.test(currentPath)
    ) {
        return null;
    }

    const normalizedPath =
        currentPath === "/"
            ? ""
            : currentPath;

    if (getRoutePolicy(currentPath).key === 'notFound') return <PageNotFound />;

    return (
        <Navigate
            to={
                `/${defaultLng}${normalizedPath}${location.search}${location.hash}`
            }
            replace
        />
    );
}


export default function LanguageRouter() {
    return (
        <Routes>

            <Route
                path="/:lang/*"
                element={
                    <WithLanguageRouter />
                }
            />

            <Route
                path="*"
                element={
                    <WithoutLanguageRouter />
                }
            />

        </Routes>
    );
}
