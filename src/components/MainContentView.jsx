import { Suspense } from "react";
import { useLocation, useRoutes } from "react-router-dom";
import ResearchHub from './screen/post/ResearchHub';
import GoogleAds from "@src/components/adsense/GoogleAds";
import DataLoadingPlaceholder from "@src/components/template/DataLoadingPlaceholder";
import RouteSEO from "@src/components/template/RouteSEO";
import RouteAnalytics from "@src/components/template/RouteAnalytics";
import { createAppRoutes } from "@src/components/appRoutes";
import { getRoutePolicy } from "@src/config/routePolicy";
// 기존 광고 복원 시 아래 import와 함수 내부 설정을 함께 활성화하고 해당 위치의 GoogleAds를 주석 처리한다.
// import KakaoAds from "@src/components/adsense/KakaoAds";
// import AdsterraBanner from "@src/components/adsense/AdsterraBanner";
// import { useVisitorCountry } from "@src/hooks/useVisitorCountry";
// import { useIsMobile } from "@src/hooks/useIsMobile";

export default function MainContentView() {
    const location = useLocation();
    const routes = useRoutes(createAppRoutes());
    // 사이드 광고는 CSS로 숨겨 화면 폭을 왕복해도 같은 광고 요소를 유지한다.
    // 검색 조건 변경이나 데이터 갱신에는 광고를 다시 요청하지 않는다.
    const adPageKey = location.pathname;
    const showAds = getRoutePolicy(location.pathname).ads !== false;
    // 기존 광고 복원용 설정 (한국: 애드핏, 해외: Adsterra).
    // const isBelowSideAdWidth = useIsMobile(991);
    // const useCompactBanner = useIsMobile(1091);
    // const visitorCountry = useVisitorCountry(location.search);
    // const useAdsterra = visitorCountry != null && visitorCountry !== "KR";

    return (
        <div className="row mb-5 pb-5">
            <div className="col-lg-2 d-none d-lg-flex justify-content-center align-items-start">
                {showAds && <GoogleAds key={`left-${adPageKey}`} vertical />}
                {/* 기존 좌측 광고 복원용
                {!isBelowSideAdWidth && visitorCountry && (useAdsterra
                    ? <AdsterraBanner key={`left-adsterra-${adPageKey}`} adKey="74d11ec5bd55d44100537e0fdfde2231" width={160} height={600} />
                    : <KakaoAds key={`left-kakao-${adPageKey}`} id="DAN-2TYGu5OktHTg0aW6" width={160} height={600} />)}
                */}
            </div>
            <div className="col-lg-8">
                <RouteSEO />
                <RouteAnalytics />
                <div className="mb-4">
                    {showAds && <GoogleAds key={`top-${adPageKey}`} />}
                    {/* 기존 상단 광고 복원용
                    <div className="d-flex justify-content-center align-items-center">
                        {visitorCountry && (useCompactBanner ? (useAdsterra
                            ? <AdsterraBanner key={`compact-adsterra-${adPageKey}`} adKey="803200a0f22a3c468a48fa872462c0b7" width={320} height={50} />
                            : <KakaoAds key={`compact-kakao-${adPageKey}`} id="DAN-lZUjWtUlP8hglGID" width={320} height={50} />) : (useAdsterra
                            ? <AdsterraBanner key={`wide-adsterra-${adPageKey}`} adKey="c0635d2c36f9e90bd00715eb73b70551" width={728} height={90} />
                            : <KakaoAds key={`wide-kakao-${adPageKey}`} id="DAN-Z2S2sYjDqUqroYxO" width={728} height={90} />))}
                    </div>
                    */}
                </div>

                {/* data-route-loading: LanguageRouter waits for this to disappear before prerender-ready. */}
                <Suspense fallback={<div data-route-loading><DataLoadingPlaceholder /></div>}>{routes}</Suspense>
                <ResearchHub contextual />
            </div>
            <div className="col-lg-2 d-none d-lg-flex justify-content-center align-items-start">
                {showAds && <GoogleAds key={`right-${adPageKey}`} vertical />}
                {/* 기존 우측 광고 복원용
                {!isBelowSideAdWidth && visitorCountry && (useAdsterra
                    ? <AdsterraBanner key={`right-adsterra-${adPageKey}`} adKey="c122a76ecae2b7efdd6a5b10f03dd1f3" width={160} height={600} />
                    : <KakaoAds key={`right-kakao-${adPageKey}`} id="DAN-WwP4DvEIbCS6Wv93" width={160} height={600} />)}
                */}
            </div>
        </div>
    )
}
