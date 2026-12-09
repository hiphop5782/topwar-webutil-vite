# AI 챗봇 프록시 Worker

## 왜 필요한가 (2026-11-29 점검)

`https://ax.progamer.info`의 Ollama가 Cloudflare 뒤에서 인증 없이 열려 있다. `curl https://ax.progamer.info/api/tags`가 200과 모델 목록을 반환했다. Ollama 자체에는 인증이 없어서 Origin 헤더가 없는 서버 간 요청은 `OLLAMA_ORIGINS` 설정으로 막히지 않는다. 누구나 `/api/chat`, `/api/generate`로 GPU를 쓸 수 있고 `/api/pull`, `/api/delete`, `/api/create`로 모델을 바꿀 수 있다.

구조를 `React → topwar-ai-proxy Worker → (Cloudflare Access) → Ollama`로 바꾼다.

## Worker가 하는 일

- `POST …/api/chat`만 전달한다. 다른 Ollama API는 404다.
- 허용 Origin(`ALLOWED_ORIGINS`)이 아니면 403이다. 브라우저 밖 요청은 Origin을 위조할 수 있으므로 아래 제한이 실제 방어선이다.
- 요청 본문을 허용 목록으로 다시 만든다. 모델은 `OLLAMA_MODEL`로 고정하고 `stream:false`, `num_ctx:8192`, `num_predict:512`를 강제한다. `format` 스키마는 필수다. 메시지는 40개, 각 12,000자, 전체 96KB까지다. 이미지 등 추가 필드는 버린다.
- `AI_RATE_LIMITER` 바인딩으로 IP당 분당 12회로 제한한다.
- 응답은 `message.content`만 돌려준다. Ollama 오류 원문은 노출하지 않는다.
- 원 서버 호출에 Cloudflare Access 서비스 토큰(`CF_ACCESS_CLIENT_ID`/`CF_ACCESS_CLIENT_SECRET`)이나 `X-Proxy-Secret`(`UPSTREAM_SECRET`)을 붙인다.

시스템 프롬프트는 아직 브라우저가 보낸다. 그래서 제한 범위 안에서는 프록시를 범용 LLM처럼 쓸 수 있다. 더 막으려면 시스템 프롬프트를 Worker로 옮긴다.

검증: `npm run verify:ai-proxy` (배포 워크플로에서도 실행)

## 적용 순서

순서를 지켜야 챗봇이 끊기지 않는다.

1. **Worker 배포**
   ```powershell
   npx wrangler@4 deploy --config workers/ai-proxy/wrangler.jsonc
   ```
   Custom Domain(예: `ai.progamer.info`)이나 Route(예: `api.progamer.info/ai/*`)를 연결한다. 경로가 `/api/chat`으로 끝나면 동작한다.
2. **Cloudflare Access 서비스 토큰 만들기**: Zero Trust → Access → Service credentials → Service Tokens → Create. ID와 Secret을 Worker Secret으로 넣는다.
   ```powershell
   npx wrangler@4 secret put CF_ACCESS_CLIENT_ID --config workers/ai-proxy/wrangler.jsonc
   ```
   ```powershell
   npx wrangler@4 secret put CF_ACCESS_CLIENT_SECRET --config workers/ai-proxy/wrangler.jsonc
   ```
3. **FE 전환**: GitHub 저장소 → Settings → Secrets and variables → Actions → Variables에 `VITE_AI_PROXY_URL=https://<Worker 주소>`를 추가하고 배포한다. 운영 사이트에서 챗봇이 동작하고 Network 탭에서 요청이 Worker로 가는지 확인한다.
4. **Ollama 잠그기**: Zero Trust → Access → Applications → Add → Self-hosted, 도메인 `ax.progamer.info`. 정책은 Action `Service Auth`, Include `Service Token = 위 토큰` 하나만 둔다. 적용 후 다음 명령이 403이나 Access 로그인 페이지를 반환해야 한다.
   ```powershell
   curl.exe -s -o NUL -w "%{http_code}" https://ax.progamer.info/api/tags
   ```
5. Ollama 서버의 `OLLAMA_HOST`가 `0.0.0.0`이면 `127.0.0.1:11434`로 바꾸고 cloudflared 터널만 접근하게 한다. 공유기 포트포워딩이 있다면 지운다.

Access를 쓰지 않는다면 WAF 사용자 규칙을 대신 쓴다. `ax.progamer.info`에서 `X-Proxy-Secret` 헤더가 비밀값과 다르면 Block하고, 같은 값을 `UPSTREAM_SECRET` Secret으로 넣는다.
