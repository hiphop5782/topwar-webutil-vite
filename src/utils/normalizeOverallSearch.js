import { normalizeNicknameForSearch, PRINTABLE_ASCII } from "./normalizeNicknameForSearch.js";

export function normalizeOverallSearch(value) {
    const normalized = normalizeNicknameForSearch(value);
    // ASCII output has nothing for NFKD, mark stripping or the ß/ς folds below to change.
    if (PRINTABLE_ASCII.test(normalized)) return normalized;
    // Use the shared visual-character mappings while preserving the overall
    // search's decomposed Hangul, accent-insensitive and sharp-S matching.
    return normalized
        .normalize("NFKD")
        .replace(/\p{M}+/gu, "")
        .replaceAll("ß", "ss")
        .replaceAll("ς", "σ");
}
