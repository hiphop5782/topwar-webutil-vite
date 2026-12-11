import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";
import SEO from "@src/components/template/SEO";
import "./PageNotFound.css";

export default function PageNotFound() {
    const location = useLocation();
    const { t } = useTranslation("seo");

    const language = location.pathname.split("/")[1];
    const supportedLanguages = ["ko", "en", "ja"];

    const homePath = supportedLanguages.includes(language)
        ? `/${language}`
        : "/ko";

    return (
        <>
            <SEO
                title={t("notFound.title")}
                description={t("default.description", {
                    title: t("notFound.title"),
                })}
                noindex
            />

            <div className="not-found">
                <div className="not-found-code">404</div>

                <h1>{t("notFound.title")}</h1>

                <p>{t("common:notFound.description")}</p>

                <Link
                    to={homePath}
                    className="not-found-home"
                >
                    {t("common:notFound.home")}
                </Link>
            </div>
        </>
    );
}
