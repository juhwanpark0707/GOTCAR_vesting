# 검증 결과 — 2026-12-01 (한국 시간)

## 현재 결과

- 모의 RPC/지갑 및 시간대 단위·컴포넌트 테스트: **64개 통과**. 대납 서명, 위조 요청, 대상 검증, 비용 제한, 전송 응답 손실·서버 재시작, 키 입력 형식 및 사용자 지갑의 유료 전송 경로 차단 포함.
- 실제 로컬 Redis 7의 비용 예약 Lua 검증: 중복·예산·만료·횟수 제한·만료된 작업자 차단 통과. 24개 동시 요청에서 거래 기록/비용 예약 1건만 생성. `scripts/check-sponsor-redis.py`로 재현. 테스트 컨테이너는 종료함.
- 실제 BSC 읽기 전용 통합 테스트: **3개 통과**. 운영 어댑터의 배포 코드·토큰 코드 해시 확인, owner/start/duration/end/cliff·수량 조회, cliff 전후 vestedAmount, 미래 시점 조회, release eth_call simulation.
- 모의 지갑 + 기록된 온체인 RPC 응답을 재생하는 Edge 브라우저 테스트: **10개 통과**. 언어 저장, 등록/미등록 지갑, 300만 수량, 잘못된 체인, 임의 계약 차단, 모바일 가로 넘침, 미국 시간대 저장·미래 수량 조회, 무료 수령 검토 후 취소, RPC 장애 시 수령 차단, 한·영 텍스트 안내 및 데스크톱/모바일 배치 확인.
- 실제 RPC에 연결하는 Edge 브라우저 조회 테스트: **1개 통과**. 모의 수령 지갑 연결 후 실제 블록에서 3,000,000 할당량과 수령 가능 상태 표시 확인. 서명/전송 미실행.
- TypeScript 및 Vite production build: 통과.
- npm audit: 알려진 취약점 0개. 전문 보안 감사의 대체가 아닙니다.

기본 npm test는 네트워크 없는 64개를 실행하며, 실 RPC 3개는 RUN_LIVE=1일 때만 실행합니다. 기본 브라우저 테스트는 10개를 실행하며 실 RPC UI는 RUN_LIVE_UI=1일 때만 실행합니다. 실제 자산을 이동한 테스트는 없습니다. 운영 대납의 키·Redis 연동은 unsigned challenge 저장/재조회로 확인했습니다. 실제 투자자의 첫 수령은 별도로 완료해야 합니다.

## 베스팅 실행 코드 재현

제공된 TokenVestingWithCliff 소스, Solidity 0.8.25 및 OpenZeppelin 5.5.0 소스 묶음, optimizer 비활성·200 runs, Cancun 설정으로 컴파일했습니다. start/duration/cliff immutable에 온체인 값을 대입한 후 **실행 코드가 배포본과 바이트 단위로 일치**했습니다. 단순 함수 호출 성공만으로 검증을 선언하지 않았습니다.

CBOR 메타데이터는 다릅니다. 전체 탐색기 소스 Exact Match 재인증을 수행한 것은 아니며, 파일 경로·주석 등이 다른 경우 메타데이터가 달라질 수 있습니다. 앱에서는 실제 배포 코드 전체의 keccak256 해시를 고정합니다.

재현 기록:

- artifacts/verification/vesting-standard-input.json — 상속 라이브러리를 포함한 실제 사용 소스·설정
- artifacts/verification/vesting-compiled-abi.json — 생성된 전체 ABI
- artifacts/verification/vesting-runtime-match.json — 컴파일러·런타임 비교·immutable 값
- scripts/verify-vesting.mjs — 입력 묶음을 이용한 재검증

## 검증 시 온체인 상태

- 공식 토큰: 0x368f4FB7884Bd182E45970eE1b8Becb9E53fd975, GOTCAR, 18 decimals, 총공급량 100억.
- 베스팅: 0x499772E06e2E913626c5DAE866b61B36E6F4E171.
- owner: 0xFFD3155A284e2AAd3A86D45E84A9d7e5d9e4fEC5.
- 시작: 2026-10-30 00:00:00 UTC, 전체 기간 2,592,000초.
- cliff와 종료: 2026-11-29 00:00:00 UTC (한국 09:00:00).
- 예치·현재 수령 가능 3,000,000 GOTCAR, 누적 수령 0.
- cliff 1초 전 vestedAmount 0, 정확히 cliff 시각에 3,000,000.
- release(token) eth_call simulation 성공. 실제 지갑 서명/트랜잭션 전송 없음.

수량은 이후 입금/수령에 따라 달라질 수 있으므로 앱은 매번 현재 블록에서 다시 확인합니다. duration은 cliff를 포함한 전체 기간입니다. 현재는 두 기간이 같아 cliff에서 전량 해제됩니다.

토큰은 사용자가 공식 주소로 지정했고, 제공한 탐색기 ABI·배포 코드와 실제 런타임을 대조했습니다. src/contracts/verification/gotcar.json 참고. 기존 50억 토큰 소스는 구버전으로 구분합니다.

## 남은 확인

실제 사용자의 지갑 서명과 receipt, WalletConnect Project ID·도메인·릴레이, 실제 모바일 지갑 앱, 운영 도메인에서의 보안 헤더 확인은 남아 있습니다. 사이트는 기존 소유자 비공개 접근을 유지합니다. 새 투자자의 다른 계약·수령 주소는 별도 검증 후 등록해야 합니다.


## 관리자 지급 기능 추가 (2026-12-03)

- 기존 71개 검사에 관리자 인증·API 접근 제한·일정/CSV·새 계약·공개 등록 검증을 추가: 95개 통과, 기존 선택적 실제 통합 테스트 3개 제외.
- 기존 클레임 회귀 검사 + 관리자 미설정 차단/인증된 미리보기/모바일: 13개 통과, 실제 지갑 통합 1개 제외.
- 로컬 EVM에서 Factory 및 수령자 계약 생성·예치·락업 정확한 초·선형/클리프 누적분·재실행 방지·비관리자 거부·수령자 지급을 검증.
- 관리자 지갑 미제공: 운영 관리자 접근은 비활성 상태로 배포. 임의 관리자 주소를 넣지 않음.
- 실제 관리자 로그인/Factory 메인넷 배포/실제 GOTCAR 예치는 지갑 소유자의 서명이 필요하며 수행하지 않음.
- 운영 의존성 `npm audit --omit=dev --audit-level=high`: 취약점 없음. 로컬 EVM 테스트 도구는 contract-tests 개발 전용 패키지로 분리.
