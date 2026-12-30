import { useEffect, useState } from "react";
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import { useParams } from "react-router-dom";
import { db } from "@src/db/firebase";
import { REPORT_FILE_ACCEPT, readCharacterReport } from "@src/services/characterFileReader";
import { loadServerDirectory } from "@src/services/topwarDataRepository";
import { createSiteUrl } from "@src/utils/siteUrl";
import { DESCRIPTION_LIMIT, LISTING_STATUS, TITLE_LIMIT, deleteListing, isAccountAdmin, listListings, saveListing } from "@src/services/accountListingRepository";
import { formatPowerM, serverSeasonLabel, toPublicReport } from "../account-report/accountReportModel";

const EMPTY_FORM = { id: "", title: "", status: "selling", description: "" };
const auth = () => getAuth(db.app);

// 화면을 숨기는 것은 편의일 뿐이고, 저장과 목록 조회는 Firestore 규칙이 관리자만 허용한다.
export default function AccountUploadPage() {
    const [user, setUser] = useState(undefined);
    const [admin, setAdmin] = useState(null);
    const [error, setError] = useState("");

    useEffect(() => onAuthStateChanged(auth(), next => {
        setUser(next);
        setAdmin(null);
        if (next) isAccountAdmin(next.uid).then(setAdmin).catch(() => { setAdmin(false); setError("관리자 여부를 확인하지 못했습니다. 잠시 후 새로고침해 주세요."); });
    }), []);

    const signIn = async () => {
        setError("");
        try {
            await signInWithPopup(auth(), new GoogleAuthProvider());
        } catch (cause) {
            if (["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(cause.code)) return;
            setError(({ "auth/configuration-not-found": "Firebase에서 구글 로그인이 아직 켜져 있지 않습니다.", "auth/operation-not-allowed": "Firebase에서 구글 로그인이 아직 켜져 있지 않습니다.", "auth/unauthorized-domain": "Firebase의 승인된 도메인에 이 사이트가 없습니다.", "auth/popup-blocked": "브라우저가 로그인 창을 막았습니다. 팝업을 허용해 주세요." })[cause.code] || "로그인하지 못했습니다.");
        }
    };

    return <main className="container py-4" style={{ maxWidth: 860 }}>
        <div className="d-flex justify-content-between align-items-center gap-2 mb-4"><h1 className="h3 m-0">계정 업로드</h1>{user && <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => signOut(auth())}>로그아웃</button>}</div>
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        {user === null && <section className="card card-body text-center py-5"><p>관리자만 사용할 수 있습니다.</p><div><button type="button" className="btn btn-primary" onClick={signIn}>구글로 로그인</button></div></section>}
        {(user === undefined || (user && admin === null)) && <p role="status">확인 중…</p>}
        {user && admin === false && <section className="card card-body"><p>이 구글 계정은 관리자로 등록되어 있지 않습니다.</p><p className="mb-0">등록에 쓰는 사용자 번호: <code>{user.uid}</code></p></section>}
        {user && admin && <ListingManager />}
    </main>;
}

function ListingManager() {
    const { lang = "ko" } = useParams();
    const [listings, setListings] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [report, setReport] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const linkOf = id => `${createSiteUrl(`/${lang}/account/viewer`)}?id=${id}`;
    const change = (key, value) => setForm(current => ({ ...current, [key]: value }));

    const refresh = () => listListings().then(setListings).catch(() => setError("업로드한 목록을 불러오지 못했습니다."));
    useEffect(() => { refresh(); }, []);

    const run = async (work, message) => {
        setBusy(true);
        setError("");
        setNotice("");
        try {
            await work();
            setNotice(message);
            await refresh();
        } catch (cause) {
            setError(cause.code === "permission-denied" ? "저장 권한이 없습니다. Firestore 규칙을 확인해 주세요." : cause.code ? "처리하지 못했습니다. 잠시 후 다시 시도해 주세요." : cause.message);
        } finally {
            setBusy(false);
        }
    };

    const reset = () => {
        setForm(EMPTY_FORM);
        setReport(null);
    };

    const openFile = async file => {
        if (!file) return;
        setBusy(true);
        setError("");
        setReport(null);
        try {
            const next = await readCharacterReport(file);
            const season = await loadServerDirectory().then(directory => serverSeasonLabel(directory, next.account.server)).catch(() => "");
            setReport(toPublicReport(next, season));
        } catch (cause) {
            setError(cause.message);
        } finally {
            setBusy(false);
        }
    };

    const submit = event => {
        event.preventDefault();
        run(async () => {
            await saveListing({ ...form, report });
            reset();
        }, form.id ? "수정했습니다." : "업로드했습니다. 아래 목록에서 링크를 복사하세요.");
    };

    const copy = async id => {
        try {
            await navigator.clipboard.writeText(linkOf(id));
            setNotice("링크를 복사했습니다.");
        } catch {
            setError("링크를 복사하지 못했습니다. '보기'로 연 뒤 주소를 복사해 주세요.");
        }
    };

    const remove = listing => {
        if (!window.confirm(`"${listing.title}"을(를) 삭제할까요? 링크도 바로 열리지 않으며 되돌릴 수 없습니다.`)) return;
        run(async () => {
            await deleteListing(listing.id);
            if (form.id === listing.id) reset();
        }, "삭제했습니다.");
    };

    return <>
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        {notice && <div className="alert alert-success" role="status">{notice}</div>}
        <form className="card card-body gap-3 mb-4" onSubmit={submit}>
            <h2 className="h5 m-0">{form.id ? "계정 수정" : "새 계정"}</h2>
            <div>
                <label className="form-label" htmlFor="listing-file">조사기 파일 (.twchar, .json){form.id && " (바꿀 때만 선택)"}</label>
                <input key={`${form.id}-${listings?.length}`} id="listing-file" type="file" className="form-control" accept={REPORT_FILE_ACCEPT} disabled={busy} onChange={event => openFile(event.target.files?.[0])} />
                <div className="form-text">UID·길드·생일은 저장하지 않고, 닉네임과 서버는 가린 상태로 저장합니다.</div>
                {report && <div className="mt-2">{report.account.nickname} · {report.account.serverLabel}{report.account.season && `(${report.account.season})`} · Lv.{report.account.level} · VIP {report.account.vip} · {formatPowerM(report.account.power)} · 영웅 {report.heroes.length}명</div>}
            </div>
            <div><label className="form-label" htmlFor="listing-title">제목</label><input id="listing-title" className="form-control" value={form.title} maxLength={TITLE_LIMIT} required onChange={event => change("title", event.target.value)} /></div>
            <div><label className="form-label" htmlFor="listing-status">판매 상태</label><select id="listing-status" className="form-select" value={form.status} onChange={event => change("status", event.target.value)}>{Object.entries(LISTING_STATUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div>
            <div><label className="form-label" htmlFor="listing-description">설명·연락처</label><textarea id="listing-description" className="form-control" rows={5} value={form.description} maxLength={DESCRIPTION_LIMIT} onChange={event => change("description", event.target.value)} /><div className="form-text">링크를 받은 사람에게 그대로 보입니다.</div></div>
            <div className="d-flex gap-2"><button type="submit" className="btn btn-primary" disabled={busy || !form.title.trim() || (!form.id && !report)}>{busy ? "처리 중…" : form.id ? "수정 저장" : "업로드"}</button>{form.id && <button type="button" className="btn btn-outline-secondary" onClick={reset}>취소</button>}</div>
        </form>
        <h2 className="h5">업로드한 계정{listings && ` ${listings.length}개`}</h2>
        {!listings && !error && <p role="status">불러오는 중…</p>}
        {listings?.length === 0 && <p className="text-muted">아직 업로드한 계정이 없습니다.</p>}
        <ul className="list-group">{listings?.map(listing => <li key={listing.id} className="list-group-item d-flex flex-wrap align-items-center gap-2">
            <div className="me-auto text-break"><b>{listing.title}</b><div className="small text-muted">{LISTING_STATUS[listing.status]} · {listing.createdAt?.toDate().toLocaleDateString("ko-KR")}</div></div>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => copy(listing.id)}>링크 복사</button>
            <a className="btn btn-sm btn-outline-secondary" href={`/${lang}/account/viewer/?id=${listing.id}`} target="_blank" rel="noreferrer">보기</a>
            <button type="button" className="btn btn-sm btn-outline-secondary" disabled={busy} onClick={() => { setReport(null); setForm({ id: listing.id, title: listing.title, status: listing.status, description: listing.description || "" }); window.scrollTo({ top: 0 }); }}>수정</button>
            <button type="button" className="btn btn-sm btn-outline-danger" disabled={busy} onClick={() => remove(listing)}>삭제</button>
        </li>)}</ul>
    </>;
}
