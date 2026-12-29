import { matchRoutes } from "react-router-dom";
import { supportedLngs } from "@src/config/languages";
import lazyPage from "@src/components/template/lazyPage";
// Already in the main bundle through LanguageRouter.
import PageNotFound from "@src/components/error/PageNotFound";

// Each screen is its own chunk so a visitor only downloads the page they open.
const Home = lazyPage(() => import("@src/components/screen/Home"));
const PostList = lazyPage(() => import("@src/components/screen/post/PostList"));
const Post = lazyPage(() => import("@src/components/screen/post/Post"));
const AppearanceGallery = lazyPage(() => import("@src/components/screen/information/appearance/AppearanceGallery"));
const JobInformation = lazyPage(() => import("@src/components/screen/information/JobInformation"));
const KartzStatistics = lazyPage(() => import("@src/components/screen/information/KartzStatistics"));
const EternalLand = lazyPage(() => import("@src/components/screen/information/el/EternalLand"));
const ELPlanner = lazyPage(() => import("@src/components/screen/information/el/ELPlanner"));
const EternalLandScore = lazyPage(() => import("@src/components/screen/information/el/EternalLandScore"));
const EternalLandDarkforce = lazyPage(() => import("@src/components/screen/information/el/EternalLandDarkforce"));
const ELScoreCalculator = lazyPage(() => import("@src/components/screen/information/el/ELScoreCalculator"));
const TopwarDataViewer = lazyPage(() => import("@src/components/screen/information/server/TopwarDataViewer"));
const TopwarPlayerDataViewer = lazyPage(() => import("@src/components/screen/information/server/TopwarPlayerDataViewer"));
const TopwarDataOverAll = lazyPage(() => import("@src/components/screen/information/server/TopwarDataOverAll"));
const TopwarTPViewer = lazyPage(() => import("@src/components/screen/information/server/TopwarTPViewer"));
const ServerDirectory = lazyPage(() => import("@src/components/screen/information/server/ServerDirectory"));
const TopwarServerDataViewer = lazyPage(() => import("@src/components/screen/information/server/TopwarServerDataViewer"));
const TopwarAllianceDataViewer = lazyPage(() => import("@src/components/screen/information/server/TopwarAllianceDataViewer"));
const TopwarPlayerMoveHistory = lazyPage(() => import("@src/components/screen/information/server/TopwarPlayerMoveHistory"));
const TopwarPlayerNicknameHistory = lazyPage(() => import("@src/components/screen/information/server/TopwarPlayerNicknameHistory"));
const TopwarPlayerDetail = lazyPage(() => import("@src/components/screen/information/server/TopwarPlayerDetail"));
const TopwarRealPowerViewer = lazyPage(() => import("@src/components/screen/information/server/TopwarRealPowerViewer"));
const KartzDataViewer = lazyPage(() => import("@src/components/screen/information/kartz/KartzDataViewer"));
const KartzSpecInformation = lazyPage(() => import("@src/components/screen/information/kartz/KartzSpecInformation"));
const KartzRankViewer = lazyPage(() => import("@src/components/screen/information/kartz/KartzRankViewer"));
const KartzServerHistoryViewer = lazyPage(() => import("@src/components/screen/information/kartz/KartzServerHistoryViewer"));
const VitalCalculator = lazyPage(() => import("@src/components/screen/calculator/VitalCalculator"));
const SkillCalculator = lazyPage(() => import("@src/components/screen/calculator/SkillCalculator"));
const ValuePackCalculator = lazyPage(() => import("@src/components/screen/calculator/VapuePackCalculator"));
const ItemLevelCostCalculator = lazyPage(() => import("@src/components/screen/calculator/ItemLevelCostCalculator"));
const FormationPerk = lazyPage(() => import("@src/components/screen/simulator/FormationPerk"));
const CompareSimulator = lazyPage(() => import("@src/components/screen/simulation/CompareSimulator"));
const TitanResearchSimulator = lazyPage(() => import("@src/components/screen/simulator/TitanResearchSimulator"));
const TitanRefineSimulator = lazyPage(() => import("@src/components/screen/simulator/TitanRefineSimulator"));
const Developer = lazyPage(() => import("@src/components/screen/Developer"));
const EmojiCreator = lazyPage(() => import("@src/components/screen/emoji/EmojiCreator"));
const LegacyEmoji = lazyPage(() => import("@src/components/screen/emoji/LegacyEmoji"));
const AccountProfilePage = lazyPage(() => import("@src/components/screen/trade/account-profile/AccountProfilePage"));
const CharacterFileViewer = lazyPage(() => import("@src/components/screen/trade/CharacterFileViewer"));
const AccountCreator = lazyPage(() => import("@src/components/screen/trade/AccountCreatorPage"));
const AccountUploadPage = lazyPage(() => import("@src/components/screen/trade/account-upload/AccountUploadPage"));
const AccountReportPage = lazyPage(() => import("@src/components/screen/trade/account-report/AccountReportPage"));
const AttendanceVoteCreator = lazyPage(() => import("@src/components/screen/vote/AttendanceVoteCreator"));
const AttendanceVoteReader = lazyPage(() => import("@src/components/screen/vote/AttendanceVoteReader"));
const AttendanceVoteHistory = lazyPage(() => import("@src/components/screen/vote/AttendanceVoteHistory"));
const AttendanceVoteManager = lazyPage(() => import("@src/components/screen/vote/AttendanceVoteManager"));
const PlanCreator = lazyPage(() => import("@src/components/screen/plan/PlanCreator"));
const PlanViewer = lazyPage(() => import("@src/components/screen/plan/PlanViewer"));
const SealStoneChaos = lazyPage(() => import("@src/components/screen/history/2026-ssc/SealStoncChaos"));
const SscDashboard = lazyPage(() => import("@src/components/screen/history/2026-ssc/SscDashboard"));
const TopwarSscPointViewer = lazyPage(() => import("@src/components/screen/history/2026-ssc/TopwarSscPointViewer"));
const SealStoneChaos2027 = lazyPage(() => import("@src/components/screen/history/2027-ssc/SealStoneChaos2027"));
const Ssc2ServerRank = lazyPage(() => import("@src/components/screen/history/2027-ssc/Ssc2ServerRank"));
const Ssc2TrainAnalyzer = lazyPage(() => import("@src/components/screen/history/2027-ssc/Ssc2TrainAnalyzer"));
const Ssc2PersonalRank = lazyPage(() => import("@src/components/screen/history/2027-ssc/Ssc2PersonalRank"));
const LionDanceRanking = lazyPage(() => import("@src/components/screen/history/liondance/LionDanceRanking"));
const CityRewardEvent = lazyPage(() => import("@src/components/screen/event/CityRewardEvent"));
const ThiefFinder = lazyPage(() => import("@src/components/screen/vip/ThiefFinder"));
const Privacy = lazyPage(() => import("@src/components/screen/etc/Privacy"));
const Contact = lazyPage(() => import("@src/components/screen/etc/Contact"));
const Disclaimer = lazyPage(() => import("@src/components/screen/etc/Disclaimer"));
const About = lazyPage(() => import("@src/components/screen/etc/About"));

// Paths are relative to /:lang. Commented-out legacy screens: kartz-spec, kartz-rank, el howto/tip/reward, data compare/realtime, information/ssc, blog.
// Built per render on purpose: shared element objects would let React skip pages when the language changes.
export const createAppRoutes = () => [
    { index: true, element: <Home /> },
    { path: "post", element: <PostList /> },
    { path: "post/:folder", element: <Post /> },
    { path: "information/appearance", element: <AppearanceGallery /> },
    { path: "information/job", element: <JobInformation /> },
    { path: "information/kartz-statistics", element: <KartzStatistics /> },
    { path: "information/el", element: <EternalLand />, children: [
        { index: true, element: <EternalLandScore /> },
        { path: "planner", element: <ELPlanner /> },
        { path: "darkforce", element: <EternalLandDarkforce /> },
        { path: "score", element: <ELScoreCalculator /> },
    ] },
    { path: "information/data", element: <TopwarDataViewer />, children: [
        { index: true, element: <TopwarPlayerDataViewer /> },
        { path: "overall", element: <TopwarDataOverAll /> },
        { path: "troops", element: <TopwarTPViewer /> },
        { path: "servers", element: <ServerDirectory /> },
        { path: "server", element: <TopwarServerDataViewer /> },
        { path: "alliance", element: <TopwarAllianceDataViewer /> },
        { path: "move", element: <TopwarPlayerMoveHistory defaultDays={7} /> },
        { path: "nickname", element: <TopwarPlayerNicknameHistory /> },
        { path: "player-detail", element: <TopwarPlayerDetail /> },
        { path: "realpower", element: <TopwarRealPowerViewer /> },
    ] },
    { path: "information/kartz", element: <KartzDataViewer />, children: [
        { index: true, element: <KartzSpecInformation /> },
        { path: "rank", element: <KartzRankViewer /> },
        { path: "server", element: <KartzServerHistoryViewer /> },
    ] },
    { path: "calculator/vital", element: <VitalCalculator /> },
    { path: "calculator/skill", element: <SkillCalculator /> },
    { path: "calculator/value-pack", element: <ValuePackCalculator /> },
    { path: "calculator/cost", element: <ItemLevelCostCalculator /> },
    { path: "simulator/formation-perk", element: <FormationPerk /> },
    { path: "simulation/compare", element: <CompareSimulator /> },
    { path: "simulator/titan-research", element: <TitanResearchSimulator /> },
    { path: "simulator/titan-refine", element: <TitanRefineSimulator /> },
    { path: "developer", element: <Developer /> },
    { path: "emoji/create", element: <EmojiCreator /> },
    { path: "emoji/list", element: <LegacyEmoji /> },
    { path: "account/viewer", element: <AccountReportPage /> },
    { path: "account/upload", element: <AccountUploadPage /> },
    { path: "account/profile", element: <AccountProfilePage /> },
    { path: "account/survey", element: <CharacterFileViewer /> },
    { path: "account/creator", element: <AccountCreator /> },
    { path: "vote/create", element: <AttendanceVoteCreator /> },
    { path: "vote/cast", element: <AttendanceVoteReader /> },
    { path: "vote/cast/:voteId", element: <AttendanceVoteHistory /> },
    { path: "vote/cast/:serverId/:voteId", element: <AttendanceVoteReader /> },
    { path: "vote/:serverId/:voteId", element: <AttendanceVoteReader /> },
    { path: "vote/manage", element: <AttendanceVoteManager /> },
    { path: "vote/manage/:voteId", element: <AttendanceVoteManager /> },
    { path: "vote/:serverId/:voteId/manage", element: <AttendanceVoteManager /> },
    { path: "plan/create", element: <PlanCreator /> },
    { path: "plan/:serverId", element: <PlanViewer /> },
    { path: "history/ssc-2026", element: <SealStoneChaos />, children: [
        { index: true, element: <SscDashboard /> },
        { path: "users", element: <TopwarSscPointViewer /> },
    ] },
    { path: "history/ssc-2027", element: <SealStoneChaos2027 />, children: [
        { index: true, element: <Ssc2ServerRank /> },
        { path: "train", element: <Ssc2TrainAnalyzer /> },
        { path: "users", element: <Ssc2PersonalRank /> },
    ] },
    { path: "history/liondance", element: <LionDanceRanking /> },
    { path: "event/city-reward", element: <CityRewardEvent /> },
    { path: "vip/:serverId", element: <ThiefFinder /> },
    { path: "privacy", element: <Privacy /> },
    { path: "contact", element: <Contact /> },
    { path: "disclaimer", element: <Disclaimer /> },
    { path: "about", element: <About /> },
    { path: "*", element: <PageNotFound /> },
];

// Loads every page chunk the URL needs (layout + child) before the first render.
export function preloadRoute(pathname) {
    const parts = pathname.split("/");
    if (supportedLngs.includes(parts[1])) parts.splice(1, 1);
    const matches = matchRoutes(createAppRoutes(), parts.join("/") || "/") || [];
    return Promise.all(matches.map(match => match.route.element?.type?.preload?.()).filter(Boolean));
}
