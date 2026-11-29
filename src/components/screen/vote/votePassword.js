// Vote documents are public, so only a salted slow hash is stored. This protects reused passwords from leaking;
// it is not server-side authorization (admin checks still run in the browser).
export const VOTE_PASSWORD_ITERATIONS = 150000;

const hex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");

export async function hashVotePassword(password, salt, iterations = VOTE_PASSWORD_ITERATIONS) {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations }, key, 256));
}

// Returns the fields to store. An empty password keeps the existing "anyone can manage" behaviour.
export async function createVotePassword(password) {
    if (!password) return {};
    const passwordSalt = hex(crypto.getRandomValues(new Uint8Array(16)));
    return { passwordHash: await hashVotePassword(password, passwordSalt), passwordSalt, passwordIterations: VOTE_PASSWORD_ITERATIONS };
}

export const voteHasPassword = vote => !!(vote?.password || vote?.passwordHash);

// Supports legacy plaintext documents until they are migrated.
export async function checkVotePassword(vote, input) {
    if (!voteHasPassword(vote)) return true;
    if (typeof input !== "string" || !input) return false;
    if (vote.passwordHash) {
        const salt = String(vote.passwordSalt || ""), iterations = Number(vote.passwordIterations) || VOTE_PASSWORD_ITERATIONS;
        // The manager screen re-checks on every live snapshot; cache the slow hash for the same input.
        const key = `${iterations}:${salt}:${input}`;
        if (!verified.has(key)) verified.set(key, hashVotePassword(input, salt, iterations));
        return await verified.get(key) === vote.passwordHash;
    }
    return vote.password === input;
}
const verified = new Map();

// Fields that replace a legacy plaintext password once the admin has proven it.
export async function legacyPasswordUpgrade(vote, input, deleteField) {
    if (!vote?.password || vote.passwordHash || vote.password !== input) return null;
    return { ...await createVotePassword(input), password: deleteField() };
}
