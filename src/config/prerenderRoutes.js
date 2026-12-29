import {
    existsSync,
    readdirSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { vipServerIds } from "./vipServers.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const markdownDirectory = path.resolve(
    __dirname,
    "../assets/md",
);

const fixedRoutes = [
    "/information/appearance",
    "/",
    "/post",
    "/information/job",
    "/information/kartz-statistics",
    "/information/el",
    "/information/el/darkforce",
    "/information/el/score",
    "/information/el/planner",
    "/information/data",
    "/information/data/servers",
    "/information/data/server",
    "/information/data/alliance",
    "/information/data/move",
    "/information/data/nickname",
    "/information/data/player-detail",
    "/information/data/realpower",
    "/information/data/overall",
    "/information/data/troops",
    "/information/kartz",
    "/information/kartz/rank",
    "/information/kartz/server",
    "/calculator/vital",
    "/calculator/skill",
    "/calculator/value-pack",
    "/calculator/cost",
    "/simulator/formation-perk",
    "/simulator/titan-research",
    "/simulator/titan-refine",
    "/simulation/compare",
    "/developer",
    "/about",
    "/emoji/create",
    "/emoji/list",
    "/account/viewer",
    "/account/survey",
    "/account/upload",
    "/account/profile",
    "/account/creator",
    "/vote/create",
    "/plan/create",
    "/history/ssc-2026",
    "/history/ssc-2026/users",
    "/history/ssc-2027",
    "/history/ssc-2027/train",
    "/history/ssc-2027/users",
    "/history/liondance",
    "/event/city-reward",
    "/privacy",
    "/contact",
    "/disclaimer",
    "/vote/cast",
    "/vote/manage"
];

const postRoutes = readdirSync(markdownDirectory, {
    withFileTypes: true,
})
    // 폴더만 선택
    .filter((entry) => entry.isDirectory())

    // 임시·비공개 게시물 제외
    .filter((entry) => !entry.name.startsWith("9999-99-99"))

    // 실제 readme.md가 있는 폴더만 선택
    .filter((entry) =>
        existsSync(
            path.join(
                markdownDirectory,
                entry.name,
                "readme.md",
            ),
        ),
    )

    // /post/:folder 형식으로 생성
    .map((entry) => `/post/${entry.name}`);

// VIP 라운지는 메뉴에 노출되므로 HTTP 200과 noindex를 가진 정적 페이지로 생성한다.
const vipRoutes = vipServerIds.map((id) => `/vip/${id}`);

export const prerenderRoutes = [
    ...new Set([
        ...fixedRoutes,
        ...postRoutes,
        ...vipRoutes,
    ]),
];
