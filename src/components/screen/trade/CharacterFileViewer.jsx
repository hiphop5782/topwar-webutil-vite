import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import './CharacterFileViewer.css';

const API = (import.meta.env.VITE_CHARACTER_FILE_API_URL || 'https://api.progamer.info/character-files').replace(/\/$/, '');
const mechas = {1002: '사막 정찰자 E-100', 1003: '질풍의 불꽃 Rx', 1004: '파도 분쇄자 BW-3', 1005: '파멸의 톱날 D-4', 1006: '광휘의 기사 LP-4', 1007: '블레이드 엔젤 BA-6', 1008: '메카모함'};
const position = {0: 5, 1: 1, 2: 4, 3: 7, 4: 3, 5: 6, 6: 9};
const labels = {
    ko: {title: '캐릭터 조사 결과', upload: '전용 파일 열기', busy: '파일 확인 중…', clear: '닫기', tabs: ['부대', '영웅', '동물', '메카·HT', '군진', '외관', '아이템'], owned: '보유', absent: '미보유', unknown: '미확인'},
    en: {title: 'Character survey', upload: 'Open survey file', busy: 'Opening…', clear: 'Close', tabs: ['Troops', 'Heroes', 'Beasts', 'Mecha / HT', 'Formations', 'Appearances', 'Inventory'], owned: 'Owned', absent: 'Not owned', unknown: 'Unknown'},
    ja: {title: 'キャラクター調査結果', upload: '調査ファイルを開く', busy: '確認中…', clear: '閉じる', tabs: ['部隊', '英雄', '動物', 'メカ・HT', '陣形', '外観', 'アイテム'], owned: '所有', absent: '未所有', unknown: '未確認'}
};
const num = n => n == null ? '—' : Number(n).toLocaleString('ko-KR', {maximumFractionDigits: 3});
const value = o => o.displayValue || (o.value == null ? '—' : `+${num(o.value)}${['percent', '%'].includes(o.unit) ? '%' : ''}`);

function Animal({animal}) {
    if (!animal) return <span className="cf-muted">미장착</span>;
    return <><h3>{animal.name || '이름 미확인'}</h3><p>Lv.{animal.level ?? '—'} · {'★'.repeat(Math.min(10, animal.star || 0))} · 잠재력 {num(animal.potential)}</p><dl>{animal.options.map((o, i) => <div key={i}><dt>{o.kind === 'main' ? '주요 · ' : ''}{o.name || '옵션 미확인'}</dt><dd>{value(o)}</dd></div>)}</dl></>;
}

export default function CharacterFileViewer() {
    const {lang} = useParams(), t = labels[lang] || labels.ko;
    const [data, setData] = useState(null), [tab, setTab] = useState(0), [error, setError] = useState(''), [busy, setBusy] = useState(false), [field, setField] = useState(1), [search, setSearch] = useState('');
    const [source, setSource] = useState(null), [link, setLink] = useState(null), [pending, setPending] = useState(false), [note, setNote] = useState('');
    const [create, notice, copy, copied, remove, removed, unavailable, failed, hint] = ({
        en: ['Create link', 'Anyone with the link can view this survey for 24 hours. Only the encrypted file is stored.', 'Copy link', 'Copied', 'Revoke link', 'Link revoked. Changes may take a minute.', 'Link unavailable or expired. For a new link, retry in a minute.', 'Could not complete the request. Please try again.', 'Select a .twchar file saved by the survey tool.'],
        ja: ['リンク作成', '暗号化ファイルを保存し、リンクを知る人全員が24時間閲覧できます。', 'コピー', 'コピーしました', '共有を停止', '停止しました。反映に約1分かかる場合があります。', 'リンクが無効または期限切れです。作成直後は1分後に再試行してください。', '処理に失敗しました。再試行してください。', '調査ツールで保存したファイルを選択してください。'],
        ko: ['공유 링크 만들기', '암호화된 파일을 저장합니다. 링크가 있는 누구나 24시간 동안 열람할 수 있습니다.', '링크 복사', '복사 완료', '공유 중지', '공유를 중지했습니다. 반영까지 약 1분 걸릴 수 있습니다.', '만료되었거나 사용할 수 없는 링크입니다. 방금 만들었다면 1분 뒤 다시 열어 주세요.', '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.', '조사기에서 저장한 전용 파일을 선택하세요.']
    })[lang] || [];
    async function publish(revoking) {
        setPending(true); setNote('');
        const current = ticket.current;
        try {
            const response = await fetch(API + (revoking ? '/revoke' : '/share'), {method: 'POST', body: revoking ? link.id + ':' + link.revoke : source, headers: {'Content-Type':'application/octet-stream'}, credentials:'omit', cache:'no-store', redirect:'error', signal: AbortSignal.timeout(90000)});
            const result = await response.json();
            if (current !== ticket.current) return;
            if (!response.ok) throw Error();
            if (revoking) {setLink(null); setNote(removed);}
            else if (result.id && result.revoke) setLink({...result, url:'https://topwar.sysout.co.kr/' + lang + '/account/survey/#share=' + result.id});
            else throw Error();
        } catch {if (current === ticket.current) setNote(failed);}
        finally {setPending(false);}
    }
    const controller = useRef(null), ticket = useRef(0);
    useEffect(() => () => {controller.current?.abort();}, []);
    function clear() {setLink(null); setSource(null); setNote(''); if (location.hash.startsWith('#share=')) history.replaceState(history.state, '', location.pathname + location.search); ticket.current++; controller.current?.abort(); setData(null); setBusy(false); setError(''); setSearch('');}
    useEffect(() => {
        function follow() {
            const id = location.hash.match(/^#share=([a-f0-9-]{36})$/)?.[1];
            if (id) open(id, true);
            else if (location.hash.startsWith('#share=')) {clear(); setError(unavailable);}
        }
        follow();
        window.addEventListener('hashchange', follow);
        return () => window.removeEventListener('hashchange', follow);
    }, [lang]);
    async function open(file, shared = false) {
        if (!file) return;
        if (!shared) clear();
        setSource(null); setLink(null); setNote('');
        const current = ++ticket.current; controller.current?.abort();
        setData(null); setError(''); setSearch('');
        if (!shared && !file.name.toLowerCase().endsWith('.twchar')) {setBusy(false); setError('조사기에서 저장한 .twchar 파일을 선택해 주세요.'); return;}
        if (!shared && (file.size > 24 * 1024 * 1024 || file.size < 100)) {setBusy(false); setError('파일 크기를 확인해 주세요. 최대 24MB까지 열 수 있습니다.'); return;}
        setBusy(true); controller.current = new AbortController();
        const timeout = setTimeout(() => controller.current?.abort(), 90000);
        try {
            const response = await fetch(API + (shared ? '/shared' : '/view'), {method: 'POST', body: file, credentials: 'omit', cache: 'no-store', headers: {'Content-Type': 'application/octet-stream'}, signal: controller.current.signal});
            const result = await response.json();
            if (shared && !response.ok) throw Error(response.status === 404 ? unavailable : failed);
            if (!response.ok || !result.ok) throw Error(({CHARACTER_KEYS_NOT_CONFIGURED: '파일 열기 서버가 아직 준비되지 않았습니다.', UNKNOWN_CHARACTER_KEY: '이 파일의 저장 키를 서버에서 찾지 못했습니다. 관리자에게 문의해 주세요.', RATE_LIMITED: '잠시 후 다시 열어 주세요.', INVALID_CHARACTER_FILE: '파일이 손상되었거나 지원하지 않는 조사 파일입니다.'})[result.error] || '조사 파일을 열지 못했습니다.');
            if (current !== ticket.current) return;
            if (!shared) setSource(file);
            setData(result.view); setTab(0); setField(result.view.beasts.fields[0]?.id || 1);
        } catch (e) {if (current === ticket.current) setError(e.name === 'AbortError' ? '파일 열기가 중단되었거나 시간이 초과됐습니다.' : e.message);}
        finally {clearTimeout(timeout); if (current === ticket.current) setBusy(false);}
    }
    const selectedField = data?.beasts.fields.find(f => f.id === field);
    return <main className="character-file-viewer container py-4">
        <header className="cf-header"><div><span className="cf-eyebrow">TOP WAR</span><h1>{t.title}</h1></div><div className="cf-actions"><label className={`btn btn-primary ${busy ? 'disabled' : ''}`}>{busy ? t.busy : t.upload}<input type="file" accept=".twchar,application/octet-stream" disabled={busy || pending} onChange={e => {open(e.target.files?.[0]); e.target.value = '';}} /></label>{(data || busy) && <button className="btn btn-outline-secondary" disabled={pending} onClick={clear}>{t.clear}</button>}</div></header>
        {source && <section className="border rounded p-3 mb-3">
            <p className="mb-2">{notice}</p>
            {link && <input className="form-control mb-2" aria-label={copy} readOnly value={link.url} onFocus={e => e.target.select()} />}
            <div className="d-flex gap-2 flex-wrap align-items-center">
                {!link ? <button disabled={pending} className="btn btn-primary" onClick={() => publish(false)}>{pending ? '…' : create}</button> : <>
                    <button className="btn btn-primary" onClick={async () => {try {await navigator.clipboard.writeText(link.url); setNote(copied);} catch {setNote(failed);}}}>{copy}</button>
                    <button className="btn btn-outline-danger" disabled={pending} onClick={() => publish(true)}>{remove}</button>
                    <small>{new Date(link.expires).toLocaleString(lang)}</small>
                </>}
                <span role="status">{note}</span>
            </div>
        </section>}
        {error && <div role="alert" className="alert alert-danger">{error}</div>}
        {!data && !busy && !error && <section className="cf-empty"><b>.twchar</b><p>{hint}</p></section>}
        {busy && <div role="status" className="cf-empty">{t.busy}</div>}
        {data && <>
            <section className="cf-account"><h2>{data.account.nickname || t.title}</h2><span>S{data.account.server || '—'} · Lv.{data.account.level ?? '—'} · VIP {data.account.vip ?? '—'}</span><span className="cf-muted">{data.collectedAt ? new Date(data.collectedAt).toLocaleString() : ''} · {data.version}</span><span className={data.ok ? 'cf-positive' : 'cf-warning'}>{data.ok ? '조사 완료' : '일부 조사 미완료'}{!data.qualityOk && ' · 확인할 항목 있음'}</span></section>
            <nav className="cf-tabs" aria-label="조사 항목">{t.tabs.map((name, i) => <button aria-pressed={tab === i} className={tab === i ? 'selected' : ''} key={name} onClick={() => {setTab(i); setSearch('');}}>{name}</button>)}</nav>
            {tab === 0 && <div className="cf-grid">{data.troops.length === 0 && <p>완료된 실전 부대 조사가 없습니다.</p>}{data.troops.map(m => <article className="cf-card" key={m.number}><span className="cf-eyebrow">부대 {m.number} · {m.armyName}</span><h2>{m.power == null ? '—' : (m.power / 1e6).toFixed(2) + 'M'}</h2><p>전체 출정 <b>{num(m.size)}</b></p><p>{m.heroes.map(h => h.name || t.unknown).join(' · ')}</p><dl>{m.stats.map((s, i) => <div key={i}><dt>{s.name}</dt><dd>{s.value || '—'}</dd></div>)}</dl></article>)}</div>}
            {tab === 1 && <div className="cf-grid">{data.heroes.map((h, i) => <article className="cf-card" key={i}><h3>{h.name || t.unknown}</h3><p>Lv.{h.level ?? '—'} · {'★'.repeat(Math.min(10, h.star || 0))}</p><p>전속 {h.exclusive ?? '—'} · 각성 {h.awakening ?? '—'}</p><div className="cf-tags">{h.skills.map(s => <span key={s.slot}>슬롯 {s.slot}: Lv.{s.level ?? '—'}</span>)}</div></article>)}</div>}
            {tab === 2 && <><p>보유 동물 {num(data.beasts.count)}마리</p><div className="cf-tabs">{data.beasts.fields.map(f => <button className={field === f.id ? 'selected' : ''} key={f.id} onClick={() => setField(f.id)}>{f.id}영역 · {f.status === 'OPEN' ? `${f.slots.filter(s => s.active).length}/${f.slots.length}` : f.status === 'LOCKED' ? '잠김' : t.unknown}</button>)}</div><div className="cf-grid">{selectedField?.slots.map(s => <article className="cf-card" key={s.id}><div className="cf-slot"><b>슬롯 {s.id} · Lv.{s.level ?? '—'}</b><span className={s.active ? 'cf-positive' : 'cf-muted'}>{s.active ? '보너스 활성' : '보너스 비활성'}</span></div><Animal animal={s.beast} /></article>)}</div><details className="cf-card mt-4"><summary>보유 동물 전체</summary><input className="form-control my-3" placeholder="동물 이름 검색" value={search} onChange={e => setSearch(e.target.value)} /><div className="cf-grid">{data.beasts.items.filter(b => (b.name || '').includes(search)).slice(0,100).map((b, i) => <article className="cf-card" key={i}><span className="cf-muted">{b.placementStatus === 'EQUIPPED' ? '장착 중' : b.placementStatus === 'UNEQUIPPED' ? '미장착' : '장착 여부 미확인'}</span><Animal animal={b} /></article>)}</div>{data.beasts.items.filter(b => (b.name || '').includes(search)).length > 100 && <p>검색 결과 중 100마리 표시</p>}</details></>}
            {tab === 3 && <><p>HT칩 {num(data.ht.count)}개 · 장착 {num(data.ht.equipped)}개</p>{data.ht.mother && <p>메카모함 부품 {data.ht.mother.currentParts}/{data.ht.mother.totalParts} · {data.ht.mother.unlockedStage}/{data.ht.mother.totalStages}단계 해제</p>}<div className="cf-grid">{data.ht.mechas.map(m => {
                const sums = new Map();
                for (const c of m.chips) for (const o of [...c.base, ...c.random]) if (o.name && o.value != null) {const key = o.name + ':' + o.unit, prev = sums.get(key); sums.set(key, {...o, value: (prev?.value || 0) + o.value});}
                return <article className="cf-card" key={m.id}><h3>{mechas[m.id] || '메카'}</h3><div className="cf-chip-layout">{m.chips.map(c => <details className="cf-chip" style={{gridArea: `${Math.floor((position[c.position] - 1) / 3) + 1} / ${(position[c.position] - 1) % 3 + 1}`}} key={c.position}><summary>{c.position === 0 ? '코어' : c.position + '번'}<br />Lv.{c.level ?? '—'}</summary><dl>{[...c.base, ...c.random].map((o, i) => <div key={i}><dt>{o.name || t.unknown}</dt><dd>{value(o)}</dd></div>)}</dl></details>)}</div><h4>장착 칩 옵션 합계</h4><small className="cf-muted">기본·랜덤 옵션 · 코어 스킬·세트 효과 제외</small><dl>{[...sums.values()].map((o, i) => <div key={i}><dt>{o.name}</dt><dd>{value(o)}</dd></div>)}</dl></article>;
            })}</div></>}
            {tab === 4 && <><div className="cf-card"><h2>과학기술 {data.formation.scienceTotal ?? '—'}/{data.formation.scienceMax ?? '—'}</h2><dl>{data.formation.science.map((s, i) => <div key={i}><dt>{s.name}</dt><dd>Lv.{s.level ?? '—'}</dd></div>)}</dl><p>특성 잔여 {num(data.formation.remaining)} · 사용 추정 {num(data.formation.estimatedSpent)}</p></div><div className="cf-grid mt-3">{data.formation.forms.map((f, i) => <article className="cf-card" key={i}><h3>{f.name}</h3><p>Lv.{f.level ?? '—'} · 등급 {f.grade ?? '—'}</p><div className="cf-tags">{f.slots.map((s, i) => <span key={i}>{s.unlocked ? s.level : '잠김'}</span>)}</div></article>)}</div></>}
            {tab === 5 && data.categories.map(c => <article className="cf-card mb-3" key={c.label}><h3>{c.label}</h3><div className="cf-highlights">{data.highlights.find(h => h.label === c.label)?.items.map(i => <div key={i.name} className={i.owned ? 'owned' : ''}><b>{i.name}</b><span>{i.owned ? t.owned : t.absent}</span></div>)}</div><div className="cf-tags">{c.names.map(n => <span key={n}>{n}</span>)}</div></article>)}
            {tab === 6 && <><article className="cf-card mb-3"><h2>다이아 합계 {num(data.diamonds)}</h2></article><input className="form-control mb-3" aria-label="아이템 검색" placeholder="아이템 검색" value={search} onChange={e => setSearch(e.target.value)} /><div className="cf-card"><dl>{data.inventory.filter(i => (i.name || '').includes(search)).slice(0,300).map((i, index) => <div key={index}><dt>{i.name || t.unknown}</dt><dd>{num(i.count)}</dd></div>)}</dl>{data.inventory.filter(i => (i.name || '').includes(search)).length > 300 && <small>검색 결과 중 300개 표시</small>}</div></>}
        </>}
    </main>;
}
