import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import dayjs from "dayjs";

import "dayjs/locale/ko";
import "dayjs/locale/ja";

import {
    supportedLngs,
    defaultLng,
} from "@src/config/languages";

/*
 * 언어마다 src/locales/{언어}/index.js가 그 언어의 namespace JSON을 모두 묶습니다.
 * 언어별로 청크가 나뉘므로 처음에는 보고 있는 언어만 내려받습니다.
 */
const languageBundles = import.meta.glob("/src/locales/*/index.js", { import: "default" });

for (const language of supportedLngs) {
    if (!languageBundles[`/src/locales/${language}/index.js`]) {
        throw new Error(`지원 언어 "${language}"의 번역 묶음이 없습니다. src/locales/${language}/index.js를 확인하세요.`);
    }
}

const loadingLanguages = new Map();

// 번역을 i18next에 추가합니다. 같은 언어는 한 번만 내려받습니다.
export function loadLanguage(language) {
    const key = supportedLngs.includes(language) ? language : defaultLng;
    if (!loadingLanguages.has(key)) {
        loadingLanguages.set(key, languageBundles[`/src/locales/${key}/index.js`]().then(bundle => {
            for (const [file, content] of Object.entries(bundle)) i18n.addResourceBundle(key, file.slice(2, -".json".length), content, true, true);
        }, error => {
            loadingLanguages.delete(key);
            throw error;
        }));
    }
    return loadingLanguages.get(key);
}

// 번역을 받은 뒤 언어를 바꿔, 바뀐 화면에 번역 키가 그대로 보이지 않게 합니다.
export async function changeLanguage(language) {
    await loadLanguage(language);
    return i18n.changeLanguage(language);
}

const pathLanguage = window.location.pathname.split("/")[1];
const initialLanguage = supportedLngs.includes(pathLanguage) ? pathLanguage : defaultLng;

/*
 * 다른 파일에서도 기존 방식으로 가져갈 수 있도록 다시 export합니다.
 */
export {
    supportedLngs,
    defaultLng,
};

/*
 * i18next 초기화와 현재 언어 번역 로딩 Promise입니다.
 * main.jsx는 이 Promise가 끝난 뒤 첫 화면을 그립니다.
 */
export const i18nReady = i18n
    .use(initReactI18next)
    .init({
        lng: initialLanguage,
        fallbackLng: defaultLng,
        supportedLngs,

        defaultNS: "common",
        partialBundledLanguages: true,

        load: "languageOnly",
        nonExplicitSupportedLngs: false,

        interpolation: {
            escapeValue: false,
        },

        react: {
            useSuspense: false,
            // 대체 언어(ko) 번역이 늦게 도착하면 다시 그립니다.
            bindI18nStore: "added",
        },
    })
    .then(() => loadLanguage(initialLanguage))
    // init ran before these translations existed, so resolvedLanguage fell back to ko; apply the language again.
    .then(() => i18n.changeLanguage(initialLanguage))
    .then(() => {
        // 영어·일본어 화면에서 빠진 키는 한국어로 대신 보여주므로, 화면을 그린 뒤 한국어도 받아 둡니다.
        if (initialLanguage !== defaultLng) setTimeout(() => loadLanguage(defaultLng).catch(() => {}), 0);
    });

/*
 * i18next 언어 변경 시 Day.js 언어도 변경합니다.
 */
i18n.on("languageChanged", (language) => {
    const shortLanguage =
        language?.split("-")[0] || defaultLng;

    dayjs.locale(shortLanguage);

    console.log(
        `dayjs locale 변경: ${shortLanguage}`
    );
});

export default i18n;
