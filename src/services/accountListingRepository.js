import { collection, doc, getDoc, getDocs, orderBy, query, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "@src/db/firebase";

// 목록용 정보와 본문을 나눠 저장해 관리자 목록이 본문까지 내려받지 않게 한다.
// 누가 읽고 쓸 수 있는지는 Firestore 규칙이 정한다: docs/account-upload.md
const LISTINGS = "accountListings";
const listingRef = id => doc(db, LISTINGS, id);
const reportRef = id => doc(db, LISTINGS, id, "data", "report");
const MAX_REPORT_BYTES = 1_000_000;

export const LISTING_STATUS = { selling: "판매중", reserved: "예약중", sold: "판매완료" };
export const TITLE_LIMIT = 80;
export const DESCRIPTION_LIMIT = 2000;

export async function isAccountAdmin(uid) {
    return (await getDoc(doc(db, "admins", uid))).exists();
}

export async function listListings() {
    const snapshot = await getDocs(query(collection(db, LISTINGS), orderBy("createdAt", "desc")));
    return snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
}

// 수정할 때 report를 넘기지 않으면 저장된 계정 정보는 그대로 둔다.
export async function saveListing({ id, title, status, description, report }) {
    const ref = id ? listingRef(id) : doc(collection(db, LISTINGS));
    const batch = writeBatch(db);
    batch.set(ref, { title: title.trim(), status, description: description.trim(), updatedAt: serverTimestamp(), ...(id ? {} : { createdAt: serverTimestamp() }) }, { merge: true });
    if (report) {
        const json = JSON.stringify(report);
        if (new TextEncoder().encode(json).length > MAX_REPORT_BYTES) throw new Error("계정 정보가 너무 커서 저장할 수 없습니다.");
        batch.set(reportRef(ref.id), { json });
    }
    await batch.commit();
    return ref.id;
}

export async function deleteListing(id) {
    const batch = writeBatch(db);
    batch.delete(reportRef(id));
    batch.delete(listingRef(id));
    await batch.commit();
}

export async function loadListing(id) {
    if (!/^[A-Za-z0-9]{20}$/.test(id)) return null;
    const [listing, report] = await Promise.all([getDoc(listingRef(id)), getDoc(reportRef(id))]);
    if (!listing.exists() || !report.exists()) return null;
    return { id, ...listing.data(), report: JSON.parse(report.data().json) };
}
