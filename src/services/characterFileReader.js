import { normalizeReport } from "@src/components/screen/trade/account-report/accountReportModel";

const API = (import.meta.env.VITE_CHARACTER_FILE_API_URL || "https://api.progamer.info/character-files").replace(/\/$/, "");
const MAX_FILE = 24 * 1024 * 1024;
const MESSAGES = {
    CHARACTER_KEYS_NOT_CONFIGURED: "파일 열기 서버가 아직 준비되지 않았습니다.",
    NOT_FOUND: "파일 열기 서버가 아직 준비되지 않았습니다.",
    UNKNOWN_CHARACTER_KEY: "이 파일의 저장 키를 서버에서 찾지 못했습니다. 관리자에게 문의해 주세요.",
    RATE_LIMITED: "잠시 후 다시 열어 주세요.",
    FILE_TOO_LARGE: "파일 크기를 확인해 주세요. 최대 24MB까지 열 수 있습니다.",
    INVALID_CHARACTER_FILE: "파일이 손상되었거나 지원하지 않는 조사 파일입니다.",
};
export const REPORT_FILE_ACCEPT = ".twchar,.json,application/octet-stream,application/json";

// 조사기가 저장한 .twchar는 암호화돼 있어 서버만 풀 수 있다. 서버는 원본 대신 화면에 쓸 리포트만 돌려주고 파일을 보관하지 않는다.
async function openEncrypted(file) {
    if (file.size > MAX_FILE) throw new Error(MESSAGES.FILE_TOO_LARGE);
    let response, result;
    try {
        response = await fetch(`${API}/report`, { method: "POST", body: file, credentials: "omit", cache: "no-store", headers: { "Content-Type": "application/octet-stream" }, signal: AbortSignal.timeout(90000) });
        result = await response.json();
    } catch (cause) {
        throw new Error(cause.name === "TimeoutError" ? "파일 열기 시간이 초과됐습니다. 다시 시도해 주세요." : "파일 열기 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    }
    if (!response.ok || !result.report) throw new Error(MESSAGES[result.error] || "조사 파일을 열지 못했습니다.");
    return result.report;
}

export async function readCharacterReport(file) {
    if (await file.slice(0, 8).text() === "TWCHAR1\n") return openEncrypted(file);
    try {
        return normalizeReport(JSON.parse(await file.text()));
    } catch (cause) {
        throw cause instanceof SyntaxError ? new Error("파일을 읽지 못했습니다. 조사기에서 저장한 .twchar 또는 JSON 파일을 선택해 주세요.") : cause;
    }
}
