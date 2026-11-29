// One-off: replace plaintext vote passwords with salted hashes. Run with DRY_RUN=false to write.
import { Firestore, FieldValue } from "@google-cloud/firestore";
import { createVotePassword } from "../src/components/screen/vote/votePassword.js";

const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!serviceAccount) throw new Error("Configure the FIREBASE_SERVICE_ACCOUNT repository secret first.");
const credentials = JSON.parse(serviceAccount);
if (!credentials.project_id || !credentials.client_email || !credentials.private_key) throw new Error("INVALID_SERVICE_ACCOUNT");
const db = new Firestore({ projectId: credentials.project_id, credentials: { client_email: credentials.client_email, private_key: credentials.private_key } });
const dryRun = process.env.DRY_RUN !== "false";

// Firestore cannot query "field exists", so scan every vote; the collection is small.
const snapshot = await db.collection("votes").get();
let migrated = 0, skipped = 0, failures = 0;
for (const item of snapshot.docs) {
    const vote = item.data();
    if (typeof vote.password !== "string" || !vote.password) { skipped++; continue; }
    if (dryRun) { migrated++; continue; }
    try {
        await db.runTransaction(async transaction => {
            const current = (await transaction.get(item.ref)).data();
            if (typeof current?.password !== "string" || !current.password) return;
            // An existing hash wins; the plaintext is only removed.
            const fields = current.passwordHash ? {} : await createVotePassword(current.password);
            transaction.update(item.ref, { ...fields, password: FieldValue.delete() });
        });
        migrated++;
    } catch (error) {
        failures++;
        console.error(`Migration failed for ${item.id}: ${error.code || error.message}`);
    }
}
console.log(`${dryRun ? "[dry run] would migrate" : "Migrated"} ${migrated} votes; without plaintext ${skipped}; failures ${failures}`);
if (failures) process.exitCode = 1;
