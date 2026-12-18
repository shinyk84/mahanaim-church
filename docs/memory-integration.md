# 성경암송 · QR 기기 연결 구현 기록

## 현재 상태 (2026-12-18)

- 저장소: `shinyk84/mahanaim-church`, 브랜치 `feat/bible-memory-qr-sync`.
- 최신 origin/main 3bb3b31에서 시작했으며 기존 로컬 main과 원본 암송 앱은 보존했다.
- 교회 사이트 PC 마지막 메뉴·모바일 더보기에 **성경암송** 추가: `/#/ko/memory`.
- 첫 세트 6묶음·11절, 절 단위 표시, 20→50→80→전체 가림, 전체 회상 뒤 완료, 세트 종료 시 일정 표시를 유지했다.
- 로그인 화면 없이 기기마다 Supabase 익명 인증을 사용한다. 같은 암송자에게 승인된 기기만 같은 서버 기록에 접근한다.
- 실제 Supabase 프로젝트 생성·SQL 적용·익명 인증 활성화·실서버 검증을 완료했다. 조직 shin, 이름 mahanaim-memory, 서울, 프로젝트 ID atqvvjeekxwrxrjhjhoy. 생성 견적은 월 0달러였으며 유료 전환은 하지 않았다.
- 설정 전에는 브라우저 저장으로 동작한다. 설정 후 처음 연결할 때 기존 기록을 초기값으로 올린다. 체험 기록은 올리지 않는다.

## 프로젝트 연결 설정 (현재 적용 완료, 재설치 참고)

1. [Supabase 관리 화면](https://supabase.com/dashboard)에 로그인한다. Free 조직에 새 프로젝트를 만든다. 이름 예: `mahanaim-memory`, 지역: Seoul (`ap-northeast-2`). DB 비밀번호는 안전하게 보관하고 채팅·저장소에 올리지 않는다.
2. 프로젝트의 SQL Editor에서 `supabase/migrations/001_memory.sql` 전체를 한 번 실행한다. 기존 테이블을 지우지 않으며 첫 설치용이므로 반복 실행하지 않는다.
3. Authentication 설정에서 **Allow anonymous sign-ins**를 켠다. 이메일/비밀번호 로그인 UI를 만들 필요가 없다.
4. 현재 `memory/config.json`에 프로젝트 URL과 **publishable key**만 등록해 두었다. 이 둘은 브라우저 공개용 값이다. 필요하면 아래 Vercel 환경 변수로 덮어쓸 수 있다.
   - `MEMORY_SUPABASE_URL=https://프로젝트.supabase.co`
   - `MEMORY_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...`
   - 이전 형식의 `anon` 키도 지원한다. **service_role / sb_secret 키는 절대 쓰지 않는다.** 설정 API도 이 키들을 거부한다.
5. 새 배포 후 서로 다른 브라우저/기기로 아래 실서버 검증을 한다. 검증 전 운영 완료로 안내하지 않는다.
6. 무료 요금제 한도·일시정지 정책은 프로젝트 화면에서 확인한다. 자동 영구 보관이나 무제한 사용을 보장하지 않는다. 결제·유료 전환은 하지 않았다. 정기 자동 점검은 아래와 같이 활성화했다.

사용자가 Supabase 앱 연결과 shin 조직 생성을 승인했다. 익명 인증은 사용자가 직접 켜고 저장한 뒤 실제 인증 응답으로 확인했다. SQL 마이그레이션은 첫 승인 요청 취소 후 재요청 승인을 받아 적용했다. DB 접근에 service_role/비밀 키를 사용하거나 사용자에게 요구하지 않았다.

공식 참고: [익명 인증](https://supabase.com/docs/guides/auth/auth-anonymous), [지역](https://supabase.com/docs/guides/platform/regions), [프로젝트 일시정지](https://supabase.com/docs/guides/platform/free-project-pausing).

## 실제 사용자 흐름

**스마트폰 → PC:** PC에서 메뉴 → 기기 연결 · 기록 보관 → 스마트폰 → 이 PC. PC QR을 기존 스마트폰 카메라로 스캔하고 스마트폰에서 확인한다. PC가 기존 스마트폰의 기록에 연결된다.

**PC → 스마트폰:** PC에서 이 PC → 스마트폰. 새 스마트폰으로 스캔·연결 요청한 뒤 **원래 PC에서 확인 번호를 확인하고 허용**한다.

새 기기에 있던 별도 기록과 다른 사람 기록을 임의로 합치지 않는다. 같은 사람의 기기로 연결되면 해당 기록으로 전환하고 이전 로컬 동기화 자료는 백업 키에 보존한다. 승인 후 초기값으로 다시 올리지 않는다.

연결 QR은 5분·일회용이며 원문 비밀값은 DB에 저장하지 않는다. QR은 외부 QR 사이트에 전송하지 않고 기기에서 생성한다. 링크의 비밀값은 주소 조각(fragment)에 넣고 읽은 직후 주소에서 제거한다. 교회 페이지의 분석 도구에 QR 주소를 전달하지 않는다.

메뉴에서 연결 기기 목록·다른 기기 해제·복구 코드 발급/교체·복구 코드로 연결·기록 파일 내보내기를 지원한다. 복구 코드는 비밀번호와 같으며 별도 보관한다. 복구 코드도 DB에는 해시만 저장한다. 내보낸 JSON은 개인 보관/점검용이며 현재 자동 가져오기 UI는 없다.

## 저장과 충돌 처리

- 기존 `scripture-garden-quest-v1` 기록은 유지한다. 서버 공유 대상은 현재 첫 세트 6묶음의 암송 상태다. 구형 모드·진행 중 가림 위치·문항 순서는 기기별로 남는다.
- 회상/초기화 이벤트를 각각 UUID로 기록한다. 초기 브라우저 기록은 최초 연결의 기준값으로만 저장한다.
- 개별 이벤트를 브라우저의 별도 키에 먼저 저장하므로 같은 브라우저의 여러 탭이 동시에 기록해도 대기 목록을 덮어쓰지 않는다.
- 서버는 인증된 기기의 소속을 직접 확인한다. 사용자가 보낸 임의 profile ID를 읽기 권한으로 쓰지 않는다. 테이블 직접 접근은 차단하고 제한된 함수만 허용한다.
- 서버가 받은 이벤트만 확인 응답한다. 실패한 기록은 기기에 대기하며 재연결 때 재전송한다. 중복 ID는 한 번만 반영한다.
- 양쪽 기기의 이력을 시간순으로 다시 계산한다. 뒤늦게 올라온 예전 기록이 초기화를 취소하지 않는다. 서버가 바뀐 소속을 감지하면 이전 사람의 대기 기록은 새 사람에게 올리지 않는다.
- 계산의 하루 기준은 한국 시간으로 통일한다. 기기 시계가 정확해야 한다. 간격은 기존 1·3·7·14·30·60일 방식을 유지하며 FSRS 구현은 아니다.
- 시작·회상 후·온라인 복귀·화면 복귀·활성 화면 1분 간격으로 동기화한다. QR 대기는 창이 열려 있는 최대 5분 동안 4초 간격으로 확인한다. 실시간 소켓·유료 서비스는 사용하지 않는다.
- 통신 중단 시 열린 말씀의 결과는 저장된다. 아직 받지 않은 본문을 오프라인에서 새로 불러오는 기능은 없다.
- 기기 연결 해제는 이후 서버 접근을 차단한다. 이미 그 기기에 저장된 자료를 원격으로 지우지는 못한다. 같은 브라우저를 두 사람이 같이 쓰면 같은 기기 사용자로 인식하므로 공용 기기에 연결하지 않는다.
- 시크릿 모드 종료/브라우저 데이터 삭제로 익명 인증이 없어질 수 있다. 다른 연결 기기나 복구 코드가 필요하다.
- 기록은 사용자 요청 없이 자동 삭제하지 않는다. 다만 Auth 사용자 수동 삭제 시 해당 기기 인증은 사라진다. 익명 사용자 일괄 정리 작업을 임의로 추가하지 않는다.
- 이벤트는 증분·페이지당 최대 500건으로 전송한다. 클라이언트에 전체 이력을 보관하므로 장기간 사용 규모가 커지면 로그 압축/보관 정책을 추가해야 한다.

## 로컬 실행/검사

```
npm ci
npm run dev
npm run test:memory
node --test scripts/verses.test.cjs
```

로컬 주소: http://127.0.0.1:8768/#/ko/memory

선택적으로 `.env.example`을 `.env`로 복사해 공개 연결 정보를 넣는다. 비밀 키를 쓰지 않는다. `.env*`는 예시 파일 외 Git에서 제외한다.

`memory/vendor.js`는 공식 Supabase SDK·qrcode를 로컬 번들로 포함하며 버전은 package-lock으로 고정한다. 변경 시 `npm run build:memory`. esbuild와 PGlite는 개발·검사용이다.

검사 결과:
- DB·동기화·공개 설정 검사 11개, 기존 본문 API 5개 검사 통과.
- 실제 PostgreSQL 엔진(PGlite)에서 권한 차단, 다른 암송자 격리, 중복 이벤트, 전체 회상 조건, 두 방향 QR·승인·만료·재사용, 이전 소속 기록 차단, 연결 해제, 복구 코드 교체, 오프라인 시간순 병합·초기화, 503건 페이지 처리 통과.
- Chrome의 별도 브라우저 3개로 두 방향 QR 연결, 기존 기기의 승인 전 접근 차단, 다른 암송자 격리, 통신 중단 중 기록→재접속/새로고침→다른 기기 반영 검증. 페이지 오류 0개. 390px 모바일 연결 메뉴도 직접 확인했으며 너비 넘침이 없고 주요 버튼 대비를 보완했다.
- 이 검사는 로컬 Auth/API 대역과 실제 SQL을 사용했다. **이후 동일 흐름을 실제 Supabase Auth·DB와 실제 본문 API로도 실행해 통과했다.** 검사용 익명 기기 계정은 일반 사용자와 분리되어 있다.

서로 다른 Chrome 컨텍스트의 실서버 검증은 완료했다. 실제 PC/휴대폰 기기로 추가 확인할 항목은 신규 시작, 양방향 연결, 승인 거부, 네트워크 복귀, 복구 코드, 연결 해제, 다른 사람 기록 분리, 교회 iframe/독립 QR 화면의 같은 기록 공유를 확인한다. 무료 프로젝트의 실제 인증 한도, CAPTCHA 설정 및 운영 정책도 이때 확인한다.

## 주요 파일

- `memory/game.js`: 기존 암송 UI와 저장 연결
- `memory/cloud.mjs`: 익명 인증·로컬 대기·증분 동기화
- `memory/cloud-ui.mjs`: QR·승인·연결 기기·복구 코드
- `memory/sync-core.mjs`: 충돌 병합/복습 계산
- `api/memory-config.js`: 공개 프로젝트 연결 정보만 제공
- `supabase/migrations/001_memory.sql`: 개인별 테이블·보안 함수
- `scripts/memory-sync.test.mjs`: DB/동기화 검사
- `scripts/memory-test-server.cjs`: 로컬 브라우저 검사 전용 서버. 운영에는 배포하지 않는다.


## 장기 미접속 자동 점검 (2026-12-18 활성화)

- GitHub 기본 브랜치의 `.github/workflows/memory-health.yml`이 UTC 00:17, 매월 1·4·7·10일 등 3일 간격으로 실행된다. 월 경계에는 1~3일 차이가 난다.
- 실제 PostgREST `memory_health()` 조회로 DB 안의 공개 상태 행을 확인한다. Auth의 단순 health 주소가 아니며 개인 암송 기록·익명 인증 토큰·관리자 키를 읽지 않는다.
- GitHub 저장소 변수 `MEMORY_SUPABASE_URL`, `MEMORY_SUPABASE_PUBLISHABLE_KEY` 설정 완료. 이 값은 공개용이다.
- 첫 수동 실행 성공: https://github.com/shinyk84/mahanaim-church/actions/runs/50242913260
- 실패 시 GitHub Actions가 실패 상태를 기록한다. 별도 메일·메신저 전송 서비스는 연결하지 않았다. 알림 수신은 사용자의 GitHub 알림 설정을 따른다.
- 무료 Supabase가 충분한 활동이 없다고 판단하면 점검이 있어도 일시정지될 수 있다. 이것은 별도 백업을 대신하지 않으며 데이터 영구 보관을 보장하지 않는다.
- 공개 GitHub 저장소에 60일간 활동이 없으면 정기 워크플로가 자동 비활성화될 수 있다. 그때 Actions에서 다시 켜야 한다. 이를 감추기 위해 무의미한 커밋을 자동 생성하지 않는다.
- 공식 근거: https://supabase.com/docs/guides/platform/free-project-pausing , https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows

## 서버 보안 점검

Supabase 보안·성능·상태 점검 완료. critical/warning은 없었다. private 테이블 5개의 정책 없음 정보는 직접 접근을 전부 막고 private 권한 함수만 사용하는 의도된 구조다. 신규 인덱스 미사용 정보는 아직 사용 이력이 적은 새 서버 상태이며 삭제하지 않는다.
https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy

공개 API 함수는 SECURITY INVOKER이고, 실제 권한 처리는 노출되지 않은 memory_private 스키마의 함수가 수행한다. 해당 함수들도 auth.uid()와 기기 소속을 매번 확인한다.


## 공개 배포 확인과 후속 수정

- PR #1: https://github.com/shinyk84/mahanaim-church/pull/1 (병합 완료).
- 공개 주소: https://mahanaim-church.vercel.app/#/ko/memory
- Vercel cleanUrls가 /memory/index.html을 /memory로 바꾸어 상대 스타일·스크립트가 루트에서 요청되는 오류를 공개 검증 중 발견했다. 문서 기준 경로 /memory/와 QR 절대 경로를 적용했다.
- 사용자 요청에 따라 사이트 상단 초록·파랑 헤더 장식 띠를 제거했다.
- PR #2: https://github.com/shinyk84/mahanaim-church/pull/2 (병합 완료, 1140eff).
- 수정 후 공개 사이트에서도 실제 Supabase와 양방향 QR, 원래 기기 승인, 다른 사용자 분리, 통신 중단 결과 재전송·새로고침 후 복구를 검증했다. 페이지 오류 0개.
- 교회 메뉴 진입 iframe에서 정상 디자인, 본문 불러오기, 동기화됨 표시를 확인했다. 헤더 pseudo-element의 장식도 제거되었음을 확인했다.
- DB·동기화·설정·점검 11개 및 본문 API 5개 검사 통과. 공용 상태 조회는 개인 기록을 반환하지 않고 익명 쓰기가 차단된다.
- GitHub 자동 점검은 3일 간격으로 활성화되어 있고 첫 실행 성공을 확인했다. 기존 설교 영상 자동 갱신도 실제 새 자료가 있을 때 커밋을 남긴다. 그래도 GitHub 60일 무활동 제한이나 Supabase 무료 정책이 없어지는 것은 아니다.
