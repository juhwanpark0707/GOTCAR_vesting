# GOTCAR Claim Portal

룰데스크와 분리된 React + TypeScript + Vite 프로젝트입니다. 지갑 연결 → 배정 물량 확인 → 개별 컨트랙트 수령의 단순한 흐름입니다. 영어 기본값, 한국어 선택과 한국/UTC/미국 등 시간대 선택을 제공합니다. 브라우저에는 언어·시간대 및 진행 중 요청만 보관하며 개인 키를 전달하지 않습니다. 선택형 가스비 대납 서버의 전용 서명 키와 Redis 설정은 [SPONSORED-CLAIMS.md](SPONSORED-CLAIMS.md)를 참고하세요.

## 현재 운영 상태

현재 등록된 실제 GOTCAR 토큰과 베스팅 컨트랙트의 조회·수령 요청을 연결했습니다. 운영 사이트는 https://gotcar-claim-portal.vercel.app/ 입니다. 투자자는 무료 요청 서명만 하고, 전용 대납 지갑이 release 거래를 전송합니다. 대납 불가 시 재시도를 안내하며 이용자가 BNB를 내는 경로는 제공하지 않습니다. 가운데 단일 열로 지갑 연결·수령 패널을 표시하고, 아래에 한·영 3단계 이용 절차와 메타마스크 보안 안내를 배치합니다. 가스비 대납 안내는 패널 안에 표시하며 시간대는 연결 후 선택합니다. 개발 과정에서 실제 지급 트랜잭션을 전송하지 않았습니다.

- 공식 토큰: `0x368f4FB7884Bd182E45970eE1b8Becb9E53fd975` (BSC 56, GOTCAR, 18 decimals, 총공급량 100억)
- 베스팅: `0x499772E06e2E913626c5DAE866b61B36E6F4E171`
- 수령 지갑: `0xFFD3155A284e2AAd3A86D45E84A9d7e5d9e4fEC5`
- 검증 시 예치/수령 가능량 3,000,000 GOTCAR, 기수령 0. 항상 화면에서는 최신 온체인 값을 조회합니다.
- 시작 2026-10-30 00:00:00 UTC, cliff와 종료 2026-11-29 00:00:00 UTC (한국 09:00:00).

제공된 소스와 **Solidity 0.8.25, OpenZeppelin 5.5.0 소스 묶음, optimizer 비활성, Cancun** 조합으로 재현한 실행 코드가 배포본과 바이트 단위로 일치했습니다. start/duration/cliff immutable 값도 각각 대조했습니다. CBOR 컴파일러 메타데이터는 일치하지 않으며, 탐색기의 소스 전체 Exact Match 인증을 새로 수행한 것은 아닙니다. 검증 범위와 전체 소스·ABI는 `artifacts/verification/vesting-runtime-match.json`, `vesting-standard-input.json`, `vesting-compiled-abi.json`에 기록했습니다. 앱은 배포 코드 전체 해시를 고정해 검증합니다.

토큰 ABI와 탐색기에서 복사한 배포 코드도 확보했고 실제 토큰 코드와 일치함을 확인했습니다. `src/contracts/verification/gotcar.json` 참고. 기존 Downloads의 50억 소스는 재발행 전 버전이므로 현재 100억 발행본으로 사용하지 않습니다.

**duration은 cliff를 포함한 전체 기간입니다.** 현재는 duration과 cliff가 모두 30일이므로 cliff 시점에 전량 해제됩니다. cliff 이후 새로 30일이 추가되는 방식이 아닙니다. 추가 배정/다른 컨트랙트는 별도 검증 후 등록해야 합니다.

## 로컬 실행

```sh
npm ci
cp .env.example .env.local
npm run dev
```

PowerShell에서는 `Copy-Item .env.example .env.local`을 사용합니다. 기본 주소는 http://127.0.0.1:5173 입니다.

```sh
npm run typecheck
npm test
npm run test:ui
npm run build
npm audit
node scripts/check-chain.mjs
```

브라우저 테스트는 Windows의 Microsoft Edge를 사용합니다. 다른 환경은 `playwright.config.ts`의 `channel`을 설치된 브라우저에 맞게 수정하세요. 테스트 지갑과 RPC는 모의 구현이며 실제 자산을 이동하지 않습니다.

## 기능

- MetaMask 등 EIP-1193 브라우저 지갑, EIP-6963 지갑 검색, BSC 네트워크 전환
- WalletConnect 공식 Universal Provider + 로컬 QR 생성. Project ID 설정 시 표시
- 한국어/영어 선택 및 선택값 저장
- 기기 시간대, 한국, UTC, 미국 동부/중부/산악/서부, 영국, 일본, 싱가포르
- 초 단위 현지 시각 및 UTC 병기. IANA 시간대로 미국 서머타임 자동 처리
- 특정 미래 날짜/시각의 수량 조회: 검증된 `vestedAmount(token, uint64 timestamp)`를 같은 블록의 상태로 읽습니다. 중복되거나 존재하지 않는 DST 시각은 거절합니다
- 지갑별 복수 베스팅, 개별 수령, 전체/수령완료/수령가능/잠김 수량
- 배포 코드 해시, 온체인 수령 대상, BSC chain ID, 토큰 심볼·decimals 확인
- simulation → 가스비 확인 → 사용자 검토 → 지갑 승인 → 영수증 2확인 → 실제 Transfer 수량 표시 및 재조회
- 중복 클릭 잠금, pending 해시 저장·재접속 추적, RPC 오류 때 pending 잠금 유지
- 고급 컨트랙트 검색은 공식 레지스트리에 등록·검증된 내 컨트랙트만 허용
- 선택형 Vercel 대납 API와 Redis 요청·거래 기록. 관리자 페이지와 신규 스마트컨트랙트 없음

미래 수량은 **현재 예치량과 누적 수령량**을 기준으로 컨트랙트가 계산한 값입니다. 이후 추가 입금/수령에 따라 바뀌며 미래 수령을 예약하거나 자동 실행하지 않습니다. 과거 시점의 수량은 현재 수령량과 섞일 수 있어 조회를 허용하지 않습니다. 다음 해제 시각을 추정해 표시하지 않습니다.

## 필요한 공개 설정

| 변수 | 설명 |
| --- | --- |
| `VITE_BSC_RPC_URL` | BSC mainnet 브라우저용 HTTPS RPC. 도메인 허용목록/요청 제한 적용 권장 |
| `VITE_WALLETCONNECT_PROJECT_ID` | WalletConnect 공개 Project ID. 운영 도메인을 허용목록에 등록 |
| `VITE_GOTCAR_TOKEN_ADDRESS` | 프로젝트가 확인한 공식 GOTCAR 토큰 주소. 현재 공식 주소 기본 적용 |
| `VITE_OFFICIAL_WEBSITE_URL` | 검증된 공식 HTTPS URL. 공란이면 링크 숨김 |
| `VITE_OFFICIAL_SUPPORT_URL` | 검증된 지원 채널 HTTPS URL. 공란이면 링크 숨김 |
| `VITE_BASE_PATH` | 기본 `/`. 공식 도메인의 하위 경로 배포는 `/claim/` |

모든 `VITE_` 변수는 공개 번들에 포함됩니다. 비밀 RPC 키나 회사/사용자 지갑 개인 키를 입력하면 안 됩니다. RPC URL의 키가 필요하다면 노출을 전제로 한 제한된 브라우저용 키를 사용해야 합니다.

## 추가 컨트랙트 수령 연동 절차

1. 제공된 배포 주소의 검증된 소스, 실제 ABI, 컴파일러·라이브러리 버전 및 배포 기록을 확보합니다.
2. 공식 토큰 주소를 프로젝트 배포 기록과 토큰 전송 내역으로 확인합니다. symbol이 GOTCAR라는 사실만으로 공식 토큰임을 판단하지 마세요.
3. 온체인 beneficiary/owner가 투자자 지갑과 일치하는지 확인합니다.
4. 소스의 `release`가 지정한 토큰을 실제 수령 대상에게 지급하는지, 시작/종료/클리프/선형·분할 계산을 검토합니다. 프록시/업그레이드형 컨트랙트는 현재 어댑터로 지원하지 않습니다.
5. 정확히 호환되는 일반 또는 Cliff OpenZeppelin v5 VestingWallet일 때만 검증된 어댑터를 사용합니다. `owner`, `start`, `duration`, `end`, `released(address)`, `releasable(address)`, `vestedAmount(address,uint64)`, `release(address)`의 실제 ABI와 동작을 확인합니다.
6. 다르면 `src/contracts/adapters/`에 검증된 버전용 어댑터와 ABI를 추가하고 읽기·수령·미래수량 조회 경로에 명시적으로 연결합니다. `cliff()`는 `reviewed-oz-v5-cliff`에서 명시적으로 조회합니다. 다른 beneficiary 인터페이스 및 임의 분할 베스팅을 자동 추측하지 않습니다.
7. `src/config/vestingContracts.ts`에서 `contractType`을 검증한 어댑터로 지정하고 `verification`에 검증 소스 URL과 **현재 배포 코드의 keccak256 해시**를 기록합니다. `reviewed: true`만 임의로 켜지 마세요.
8. mainnet fork 또는 테스트 체인에서 예치·락업·부분/전체 수령·실패·토큰별 Transfer 이벤트를 검증합니다. 실제 운영 지갑과 모바일 앱 테스트를 완료한 뒤 운영 배포합니다.

검증 메타데이터 예시(실제 설정으로 그대로 사용하면 안 됨):

```ts
verification: {
  reviewed: true,
  sourceUrl: 'https://검증된-실제-배포-소스',
  runtimeCodeHash: '0x실제_배포_바이트코드의_64자리_keccak256_해시',
}
```

## 새 투자자 등록

Remix로 기존 방식에 따라 베스팅을 배포하고 GOTCAR를 예치합니다. `src/config/vestingContracts.ts`에 고유 `id`, 공개 `label`, `beneficiary`, `contractAddress`, 검증한 어댑터 및 검증 메타데이터를 추가하고 재배포합니다. 같은 beneficiary를 여러 번 등록할 수 있습니다. 주소 비교는 대소문자를 구분하지 않으며 매번 온체인 수령 대상도 검사합니다.

프론트엔드 레지스트리의 지갑 주소와 컨트랙트 간 연결은 **누구나 볼 수 있는 공개 정보**입니다. 투자자명·이메일·투자금액·계약서·비공개 정보는 넣지 마세요. 사이트의 레지스트리는 임의의 체인 전체를 스캔하는 인덱서가 아닙니다.

## Vercel 배포

1. 저장소를 Vercel에 연결하고 Root Directory를 `claim-portal`로 선택합니다.
2. Framework `Vite`, Build `npm run build`, Output `dist`를 사용합니다.
3. 위 공개 설정값을 Vercel 환경변수에 입력합니다. 수정 후 재배포해야 반영됩니다.
4. `claim` 서브도메인을 연결합니다. `/claim/` 경로는 `VITE_BASE_PATH=/claim/`로 빌드하고 상위 도메인에서 `/claim/*`를 이 출력에 연결해야 합니다. base 설정만으로 기존 도메인의 라우팅이 생성되지는 않습니다.
5. `vercel.json`의 CSP·보안 헤더가 실제 응답에 적용되는지 확인합니다. 다른 호스팅은 `public/_headers` 또는 해당 서비스의 헤더 설정을 사용합니다.

CSP의 `connect-src https:`는 설정 가능한 RPC와 WalletConnect를 지원하기 위한 범위입니다. 최종 RPC·릴레이 도메인이 확정되면 운영 헤더의 연결 허용목록을 해당 도메인으로 좁힐 수 있습니다. 외부 스크립트·분석기·추적기는 사용하지 않습니다.

## 파일 구조

```text
src/App.tsx                     단순 대시보드·지갑·언어·시간대 선택
src/i18n.ts                     한국어/영어 메시지
src/time.ts                     시간대 변환 및 DST 검증
src/config/{network,token,vestingContracts}.ts
src/contracts/abi/ozV5.ts        검증한 조회·release 인터페이스
src/contracts/adapters/ozV5.ts   검증된 일반/클리프 베스팅의 블록 고정 조회
src/contracts/policy.ts         등록·수령 대상·BigInt 검증
src/hooks/useClaim.ts           검토·서명·pending·영수증 처리
src/walletConnect.ts            제한된 WalletConnect 커넥터
src/components/Schedule.tsx     미래 시각별 온체인 수량 조회
tests/                          모의 RPC·지갑·시간대·수령 테스트
e2e/                            Edge 브라우저 UI 테스트
scripts/check-chain.mjs         읽기 전용 배포 여부 확인
```

## 검증 한계와 재현

`TEST-REPORT.md`에 모의 테스트, 실제 읽기 전용 조회·simulation 및 미검증 항목을 구분했습니다. 실제 지갑 서명, WalletConnect 릴레이 및 모바일 지갑 앱은 아직 검증하지 않았습니다. WalletConnect Project ID는 추가 설정이 필요합니다. 브라우저 MetaMask부터 사용할 수 있습니다.

검증 도구는 앱의 런타임 의존성에 포함하지 않았습니다. 아래 명령으로 기록된 소스 묶음과 컴파일러로 실행 코드 비교를 재현할 수 있습니다. 파일 원본을 덮어쓰거나 새 계약을 배포하지 않습니다.

```sh
npm install --prefix ../.contract-verification solc@0.8.25
node scripts/verify-vesting.mjs
```

실제 RPC를 사용하는 읽기 전용 통합 테스트(서명/전송 없음):

```powershell
$env:RUN_LIVE='1'
npx vitest run tests/live-vesting.test.ts
Remove-Item Env:\RUN_LIVE
```

언어는 English, 繁體中文, 简体中文, 한국어, 日本語를 지원합니다. 첫 방문 기본값은 영어와 싱가포르(Asia/Singapore, UTC+8)이며, 사용자가 선택한 언어와 시간대는 저장됩니다.

관리자 지급 기능: `/admin` (관리자 지갑 미설정 시 비활성). 설정·지갑 승인·복구 절차는 [ADMIN-GUIDE.md](ADMIN-GUIDE.md)를 참고하세요. 테스트 전 `npm ci --prefix contract-tests --ignore-scripts`를 실행합니다.
