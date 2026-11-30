# GOTCAR 운영 배포 인계

이 프로젝트는 룰데스크와 독립된 Vite 앱입니다. Supabase·DB·서버 지갑은 필요하지 않습니다. GitHub 저장소와 Vercel 프로젝트만 연결하면 기본 MetaMask 연결·온체인 조회·수령 요청을 사용할 수 있습니다. 모바일 WalletConnect에는 Reown Project ID가 추가로 필요합니다.

## 준비된 결과

- `vercel.json`: Vite 빌드·출력·보안 헤더
- `.nvmrc` / package engines: Node 24
- `.env.example`: 공개 RPC 및 공식 토큰 주소 입력 완료
- `.github/workflows/verify.yml`: push/PR 시 단위 테스트·빌드·의존성 검사·모의 브라우저 테스트
- `npm run prepare:vercel`: `../release/gotcar-claim-portal`에 독립 업로드본 생성. 기존 폴더를 덮어쓰지 않음
- 업로드본에는 Git 이력, Sites 프로젝트 ID, 계정 인증 정보, 로컬 환경변수, node_modules, 빌드 출력이 포함되지 않음

업로드본에서 다시 prepare:vercel을 실행할 필요는 없습니다. 코드·문서를 수정한 원본에서 새 경로를 지정해 내보낼 수 있습니다.

```sh
node scripts/prepare-vercel.mjs ../release/gotcar-claim-portal-next
```

## 계정 연결 후 적용할 설정

1. GitHub 사용자 `juhwanpark0707` 아래 새 비공개 저장소 `gotcar-claim-portal`을 생성합니다. 초기 README를 추가하면 파일 업로드/연결이 간단합니다.
2. 업로드본의 **내용물**을 저장소 최상위에 올립니다. node_modules나 ZIP 파일 자체를 올리지 않습니다. `.github`와 `.gitignore` 등 숨김 항목도 포함합니다.
3. Vercel의 New Project에서 위 저장소를 가져옵니다.

| Vercel 설정 | 값 |
| --- | --- |
| Root Directory | `./` (독립 업로드본 기준) |
| Framework | Vite |
| Node.js | 24.x |
| Install | `npm ci` |
| Build | `npm run build` |
| Output | `dist` |

원본 GOTCAR 상위 폴더 전체를 GitHub에 올리는 경우 Root Directory는 `claim-portal`입니다. 독립 업로드본과 혼동하지 마세요.

## 환경변수

| 변수 | 현재 준비된 값 / 남은 입력 |
| --- | --- |
| VITE_GOTCAR_TOKEN_ADDRESS | `0x368f4FB7884Bd182E45970eE1b8Becb9E53fd975` |
| VITE_BSC_RPC_URL | `https://bsc-dataseed.bnbchain.org`로 시작 가능. 전용 RPC는 확보 후 교체 |
| VITE_BASE_PATH | `/` |
| VITE_WALLETCONNECT_PROJECT_ID | 미입력. Reown 프로젝트 생성 후 입력 |
| VITE_OFFICIAL_WEBSITE_URL | 공식 홈페이지 확정 후 입력. 공란이면 숨김 |
| VITE_OFFICIAL_SUPPORT_URL | 공식 지원 채널 확정 후 입력. 공란이면 숨김 |

공식 토큰 주소와 공개 RPC는 코드 기본값에도 설정되어 있으므로 환경변수가 없어도 MetaMask부터 확인할 수 있습니다. VITE_ 값은 공개됩니다. 개인 키·시드·비밀 서버 키는 입력하지 않습니다.

## 도메인 및 모바일 연결

기본 Vercel 주소에서 먼저 조회를 확인합니다. 공식 도메인이 결정되면 Vercel Settings → Domains에 서브도메인을 추가하고 도메인 관리 화면에서 **Vercel이 실제로 표시하는 DNS 값**을 적용합니다. DNS 값은 미리 추측해 넣지 않습니다.

Reown 대시보드에서 Project ID를 발급한 뒤 실제 Vercel 주소와 공식 도메인을 origin allowlist에 등록합니다. Vercel 환경변수 수정 후 재배포하고 QR 연결을 확인합니다.

실제 테스트는 본인 수령 지갑으로 조회 → 내용·가스비 확인 → 본인 지갑의 수령 승인 순서입니다. 서명을 승인하면 실제 BSC 트랜잭션이 제출됩니다. 개발자/서버가 투자자 대신 서명하지 않습니다.

## 현재 계정 단계에서 남은 것

GitHub 커넥터의 계정은 확인됐지만 접근 가능한 저장소는 조회되지 않았습니다. Chrome은 GitHub 로그인 화면입니다. Vercel 연결은 아직 확인되지 않았습니다. 따라서 실제 GitHub 업로드·Vercel 프로젝트 생성·공식 도메인 DNS 적용은 완료된 것으로 간주하지 않습니다.

공식 안내: [Vercel 빌드 설정](https://vercel.com/docs/builds/configure-a-build), [환경변수](https://vercel.com/docs/environment-variables), [도메인](https://vercel.com/docs/domains/working-with-domains/add-a-domain), [Reown Project ID](https://docs.reown.com/cloud/relay).
