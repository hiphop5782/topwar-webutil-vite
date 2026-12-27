# 암호화된 캐릭터 조사 파일

조사기 `전체 파일 저장` → `.twchar` → 사이트 `/ko/account/survey` 업로드 → Worker에서 복호화 → 표시용 데이터 반환.

- 압축하지 않는다. RSA-OAEP(SHA-256)로 파일마다 새로 만든 AES-256 키를 감싸고 AES-GCM으로 작은 조각마다 암호화한다. Web Crypto의 표준 구현을 사용한다.
- 파일 머리글과 조각 순서·종료 표식을 인증하므로 내용 변경, 조각 삭제·교환, 중간 잘림과 뒤쪽 데이터 추가를 거부한다.
- 공개키만 조사기에 전송한다. 비밀키는 `CHARACTER_FILE_KEYS` Worker Secret에 둔다. FE의 `VITE_*`, `vars`, 조사기와 Git에 넣지 않는다.
- 업로드 파일·복호화 원본을 서버나 GitHub에 저장하지 않는다. 응답은 필요한 표시 필드만 제공하고 `Cache-Control: no-store`로 반환한다. 진단 코드·원본 게임 객체·함수 소스는 응답에서 제외한다.
- 파일 보유자가 사이트에서 표시되는 정보를 복사·캡처하는 것은 막지 못한다. Origin 검사는 브라우저 호출 범위를 제한하며, 로그인/소유권 인증을 대신하지 않는다. 파일 내용이 작성자의 진짜 조사 결과라는 서명도 제공하지 않는다.

## 온라인 공유

일반 열람은 저장하지 않는다. 공유를 명시적으로 요청한 경우에만 topwar-api Worker가 검증된 암호문을 TWCHAR_SHARES KV에 24시간 저장한다. POST /character-files/share는 id, expires, revoke를 반환한다. 사이트는 #share= 뒤의 id만 POST /character-files/shared 본문으로 전송한다. 링크 소지자는 누구나 표시 데이터를 열람할 수 있다. 생성 화면에서만 보관하는 별도 폐기 값으로 POST /character-files/revoke에 id:revoke를 보내 중지한다. 창을 닫으면 폐기 값을 잃는다. KV 전파 지연으로 생성 또는 폐기 반영에 시간이 걸릴 수 있다. 관리자 수동 삭제는 해당 KV에서 id로 처리한다.

## 최초 운영 적용

먼저 Worker를 준비하고 확인한 뒤 새 조사기를 배포한다. 키 조회 실패 시 평문으로 저장하지 않으므로 순서를 지킨다.

```powershell
node scripts/create-character-file-keys.mjs
npx wrangler@4 login
Get-Content -Raw .secrets/character-file-keys.json | npx wrangler@4 secret put CHARACTER_FILE_KEYS --config workers/topwar-data/wrangler.jsonc
npx wrangler@4 deploy --config workers/topwar-data/wrangler.jsonc
```

위 명령은 비밀키를 터미널에 출력하지 않고 표준입력으로 전달한다. `.secrets/`는 Git에서 제외된다. 키 파일은 별도의 안전한 장소에도 백업해야 한다. 파일이 이미 있으면 생성 스크립트는 그대로 재사용한다. **잃어버리거나 키를 교체하면서 이전 키를 삭제하면 기존 파일을 열 수 없다.** `--rotate`는 새 키를 추가하고 예전 키를 유지한다. 이전 Secret이 있는 운영 환경에서는 반드시 기존 키 목록과 병합한 후 배포한다.

`https://api.progamer.info/character-files/public-key`가 게임 Origin에서 200으로 응답하는지 확인한다. `ALLOWED_ORIGINS`는 사이트 도메인에만 제한하고 게임 Origin에는 공개키 조회만 허용한다. POST 업로드의 최대 크기는 24MiB, 복호화 본문 최대 크기는 16MiB이다. Worker의 메모리/CPU 요금제에 맞는 실제 큰 파일 시험이 필요하다. IP별 업로드는 분당 10회로 제한한다.

FE 기본 주소는 `https://api.progamer.info/character-files`이다. 별도 운영 주소가 필요하면 공개 서버 주소인 `VITE_CHARACTER_FILE_API_URL`만 지정한다. 업로드된 데이터는 React 메모리에 두고 닫기·새로고침하면 해제한다. localStorage/IndexedDB에 저장하지 않는다.

## 검증

```powershell
node --test scripts/character-files.test.mjs
node scripts/verify-topwar-worker.mjs
```

이 검사는 조사기의 실제 암호화 코드와 Worker의 복호화 코드 사이의 왕복, 잘림·변조·키 교체, CORS, 평문 차단과 공개키 응답의 비밀키 누출 방지를 검증한다. Cloudflare 로그인·실제 Secret 설정·운영 도메인은 별도 실서버 검사 대상이다.
