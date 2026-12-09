import LanguageRouterLink from "@src/components/template/LanguageRouterLink";
import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useRef } from "react";
import Collapse from "bootstrap/js/dist/collapse";
import { changeLanguage as loadAndChangeLanguage } from "@src/i18n";
import {
    useLocation,
    useNavigate,
    useParams,
} from "react-router-dom";

function Menu() {
    const navigate = useNavigate();
    const location = useLocation();

    const navbarRef = useRef(null);
    const collapseRef = useRef(null);
    const collapseInstanceRef = useRef(null);

    useEffect(() => {
        if (!collapseRef.current) return;

        collapseInstanceRef.current =
            Collapse.getOrCreateInstance(collapseRef.current, {
                toggle: false,
            });

        return () => {
            collapseInstanceRef.current?.dispose();
            collapseInstanceRef.current = null;
        };
    }, []);

    const toggleMenu = () => {
        collapseInstanceRef.current?.toggle();
    };

    const closeMenu = () => {
        collapseInstanceRef.current?.hide();
    };
    const closeMobileMenu = useCallback(() => {
        const collapseElement = collapseRef.current;

        if (!collapseElement) {
            return;
        }

        // PC 화면에서는 메뉴를 접지 않음
        const isMobileMenu =
            window.matchMedia("(max-width: 991.98px)").matches;

        if (!isMobileMenu) {
            return;
        }

        const collapse =
            Collapse.getOrCreateInstance(collapseElement, {
                toggle: false,
            });

        collapse.hide();
    }, []);
    useEffect(() => {
        closeMobileMenu();
    }, [
        location.pathname,
        location.search,
        location.hash,
        closeMobileMenu,
    ]);
    useEffect(() => {
        const handleOutsideClick = (event) => {
            if (!navbarRef.current) return;

            if (navbarRef.current.contains(event.target)) {
                return;
            }

            closeMenu();
        };

        document.addEventListener("mousedown", handleOutsideClick);

        return () => {
            document.removeEventListener(
                "mousedown",
                handleOutsideClick
            );
        };
    }, []);

    const { t, i18n } = useTranslation("menu");
    const { lang } = useParams();

    useEffect(() => {
        if (lang && i18n.language !== lang) {
            loadAndChangeLanguage(lang);
        }
    }, [lang, i18n]);

    const changeLanguage = useCallback(
        (newLang) => {
            const supportedLngs =
                i18n.options.supportedLngs || [];

            const languageCodes =
                supportedLngs.filter(
                    (language) =>
                        language !== "cimode"
                );

            const langRegex = new RegExp(
                `^/(${languageCodes.join("|")})(?=/|$)`
            );

            const pathWithoutLang =
                location.pathname.replace(
                    langRegex,
                    ""
                );

            const normalizedPath =
                pathWithoutLang === ""
                    ? "/"
                    : pathWithoutLang.startsWith("/")
                        ? pathWithoutLang
                        : `/${pathWithoutLang}`;

            const targetPath =
                `/${newLang}${normalizedPath === "/"
                    ? ""
                    : normalizedPath
                }`;

            loadAndChangeLanguage(newLang)
                .then(() => {
                    navigate({
                        pathname: targetPath,

                        // 기존 server 등의 파라미터 유지
                        search: location.search,

                        // 해시가 있다면 같이 유지
                        hash: location.hash,
                    });
                });
        },
        [
            navigate,
            i18n,
            location.pathname,
            location.search,
            location.hash,
        ]
    );

    // 언어에 맞는 국기 코드를 반환하는 함수
    const getFlagCode = useCallback((lang) => {
        const flags = { ko: 'kr', en: 'us', ja: 'jp' };
        return flags[lang] || 'kr'; // 기본값 kr
    }, []);



    return (
        <nav ref={navbarRef} className="navbar navbar-expand-lg app-navbar fixed-top">
            <div className="container-fluid">
                <LanguageRouterLink className="navbar-brand" to="/">Topwar Helper</LanguageRouterLink>
                <button
                    className="navbar-toggler"
                    type="button"
                    aria-controls="navbarColor01"
                    aria-label="Toggle navigation"
                    onClick={toggleMenu}
                >
                    <span className="navbar-toggler-icon"></span>
                </button>
                <div ref={collapseRef} className="collapse navbar-collapse" id="navbarColor01">
                    <ul className="navbar-nav me-auto">

                        <li className="nav-item dropdown">
                            <button type="button" className="nav-link dropdown-toggle" data-bs-toggle="dropdown" aria-haspopup="true" aria-expanded="false">{t(`menu:info.label`)}</button>
                            <div className="dropdown-menu">
                                <LanguageRouterLink className="dropdown-item" to="/information/appearance">{t('menu:appearance.title')}</LanguageRouterLink>
                                {/* <LanguageRouterLink className="dropdown-item" to="/information/decor">장식 정보</LanguageRouterLink> */}
                                {/* <LanguageRouterLink className="dropdown-item" to="/information/hero">영웅 정보</LanguageRouterLink> */}
                                <div className="dropdown-divider"></div>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/information/job`}>{t(`menu:info.sub.job`)}</LanguageRouterLink>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/information/el`}>{t(`menu:info.sub.el`)}</LanguageRouterLink>
                                <div className="dropdown-divider"></div>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/information/data`}>{t(`menu:info.sub.data`)}</LanguageRouterLink>
                                <div className="dropdown-divider"></div>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/information/kartz`}>{t(`menu:info.sub.kartz`)}</LanguageRouterLink>
                                {/* <div className="dropdown-divider"></div> */}
                                {/* <LanguageRouterLink className="dropdown-item" to={`/${lang}/information/realpower`}>
                                    {t(`menu:info.sub.realpower`)}
                                </LanguageRouterLink> */}
                            </div>
                        </li>
                        <li className="nav-item dropdown">
                            <button type="button" className="nav-link dropdown-toggle" data-bs-toggle="dropdown" aria-haspopup="true" aria-expanded="false">{t(`menu:calculator.label`)}</button>
                            <div className="dropdown-menu">
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/calculator/vital`}>{t(`menu:calculator.sub.vital`)}</LanguageRouterLink>
                                {/* <LanguageRouterLink className="dropdown-item" to="/calculator/gathering">채집 속도 계산기</LanguageRouterLink> */}
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/calculator/skill`}>{t(`menu:calculator.sub.skill-shard`)}</LanguageRouterLink>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/calculator/value-pack`}>{t(`menu:calculator.sub.store`)}</LanguageRouterLink>
                                <div className="dropdown-divider"></div>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/calculator/cost`}>
                                    {t(`menu:calculator.sub.costs`)}
                                </LanguageRouterLink>
                                {/* <a className="dropdown-item">Separated link</a> */}
                            </div>
                        </li>
                        <li className="nav-item dropdown">
                            <button type="button" className="nav-link dropdown-toggle" data-bs-toggle="dropdown" aria-haspopup="true" aria-expanded="false">{t(`menu:simulator.label`)}</button>
                            <div className="dropdown-menu">
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/simulator/titan-research`}>{t(`menu:simulator.sub.titan-research`)}</LanguageRouterLink>
                                <LanguageRouterLink className="dropdown-item" to="/simulation/compare">{t('compare:title')}</LanguageRouterLink>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/simulator/titan-refine`}>{t(`menu:simulator.sub.titan-refine`)}</LanguageRouterLink>
                                <div className="dropdown-divider"></div>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/simulator/formation-perk`}>{t(`menu:simulator.sub.formation-perk`)}</LanguageRouterLink>
                                {/* <div className="dropdown-divider"></div> */}
                                {/* <LanguageRouterLink className="dropdown-item" to={`/${lang}/simulator/random`}>{t(`menu:simulator.sub.random`)}</LanguageRouterLink> */}
                                {/* <LanguageRouterLink className="dropdown-item" to={`/${lang}/simulator/slot`}>{t(`menu:simulator.sub.slot`)}</LanguageRouterLink> */}
                                {/* <LanguageRouterLink className="dropdown-item" to={`/${lang}/simulator/luckybox`}>{t(`menu:simulator.sub.luckybox`)}</LanguageRouterLink> */}
                                {/* <div className="dropdown-divider"></div> */}
                                {/* <LanguageRouterLink className="dropdown-item" to={`/${lang}/simulator/lotto`}>{t(`menu:simulator.sub.lotto`)}</LanguageRouterLink> */}
                                {/* <LanguageRouterLink className="nav-link" to="/simulator/hero">데미지계산기</LanguageRouterLink> */}
                            </div>
                        </li>
                        <li className="nav-item dropdown">
                            <button type="button" className="nav-link dropdown-toggle" data-bs-toggle="dropdown" aria-haspopup="true" aria-expanded="false">{t(`menu:util.label`)}</button>
                            <div className="dropdown-menu">
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/emoji/create`}>{t(`menu:util.sub.emoji.create`)}</LanguageRouterLink>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/emoji/list`}>{t(`menu:util.sub.emoji.list`)}</LanguageRouterLink>
                                <div className="dropdown-divider"></div>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/event/city-reward`}>{t(`menu:util.sub.reward-finder`)}</LanguageRouterLink>
                            </div>
                        </li>
                        <li className="nav-item dropdown">
                            <button type="button" className="nav-link dropdown-toggle" data-bs-toggle="dropdown" aria-haspopup="true" aria-expanded="false">{t(`menu:history.label`)}</button>
                            <div className="dropdown-menu">
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/history/ssc-2026`}>{t(`menu:history.sub.ssc2026`)}</LanguageRouterLink>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/history/ssc-2027`}>
                                    {t(`menu:history.sub.ssc2027`)}
                                </LanguageRouterLink>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/history/liondance`}>{t(`menu:history.sub.liondance`)}</LanguageRouterLink>
                            </div>
                        </li>
                        {/* <li className="nav-item dropdown">
                            <button type="button" className="nav-link dropdown-toggle" data-bs-toggle="dropdown" aria-haspopup="true" aria-expanded="false">계정</button>
                            <div className="dropdown-menu">
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/account/profile`}>계정 프로필</LanguageRouterLink>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/account/viewer`}>{t(`menu:account.sub.viewer`)} (구현중)</LanguageRouterLink>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/account/creator`}>{t(`menu:account.sub.creator`)} (구현중)</LanguageRouterLink>
                            </div>
                        </li> */}
                        <li className="nav-item dropdown">
                            <button type="button" className="nav-link dropdown-toggle" data-bs-toggle="dropdown" aria-haspopup="true" aria-expanded="false">{t(`menu:vip-lounge.label`)}</button>
                            <div className="dropdown-menu">
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/vip/3223`}>{t(`menu:vip-lounge.sub.s3223`)}</LanguageRouterLink>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/vip/3396`}>{t(`menu:vip-lounge.sub.s3396`)}</LanguageRouterLink>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/vip/3436`}>{t(`menu:vip-lounge.sub.s3436`)}</LanguageRouterLink>
                                <LanguageRouterLink className="dropdown-item" to={`/${lang}/vip/4369`}>{t(`menu:vip-lounge.sub.s4369`)}</LanguageRouterLink>
                            </div>
                        </li>
                        <li className="nav-item">
                            <LanguageRouterLink className="nav-link" to={`/${lang}/developer`}>{t(`menu:developer.label`)}</LanguageRouterLink>
                        </li>

                        <li className="nav-item">
                            <LanguageRouterLink className="nav-link" to={`/${lang}/post`}>{t(`menu:post.label`)}</LanguageRouterLink>
                        </li>

                        {/* 언어 선택 */}
                        <li className="dropdown app-navbar__language ms-lg-3 mt-2 mt-lg-0">
                            <button className="btn btn-outline-secondary btn-sm dropdown-toggle d-flex align-items-center" type="button" data-bs-toggle="dropdown">
                                <span className={`fi fi-${getFlagCode(i18n.language)} me-2`}></span>
                                {i18n.language.toUpperCase()}
                            </button>
                            <ul className="dropdown-menu dropdown-menu-end">
                                <li>
                                    <button className="dropdown-item d-flex align-items-center" onClick={() => changeLanguage('ko')}>
                                        <span className="fi fi-kr me-2"></span> 한국어
                                    </button>
                                </li>
                                <li>
                                    <button className="dropdown-item d-flex align-items-center" onClick={() => changeLanguage('en')}>
                                        <span className="fi fi-us me-2"></span> English
                                    </button>
                                </li>
                                <li>
                                    <button className="dropdown-item d-flex align-items-center" onClick={() => changeLanguage('ja')}>
                                        <span className="fi fi-jp me-2"></span> 日本語
                                    </button>
                                </li>
                            </ul>
                        </li>
                    </ul>

                    {/* <button className="btn btn-primary mt-3 navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#navbarColor01" aria-controls="menuCollapse" aria-expanded="true">메뉴 접기</button> */}
                    {/* <div className="navbar-toggler border border-0 mt-2 text-center" data-bs-toggle="collapse" data-bs-target="#navbarColor01" aria-controls="menuCollapse" aria-expanded="true"
                        style={{ cursor: "pointer" }}>
                        <FaArrowUp />
                        <span className="mx-2">메뉴 접기</span>
                        <FaArrowUp />
                    </div> */}
                </div>
            </div>
        </nav>
    );
}

export default Menu;
