# `stitch-m3-mapping`

> Version: `1.0.1` · SSOT: [`SKILL.md`](SKILL.md) · Repository: [`Arous/arous-skills`](../../README.md)

**Google Stitch** 시안(`DESIGN.md` / Stitch MCP)을 **Material Design 3(`m3.material.io`)** 토큰·컴포넌트 규격에 **1:1로 매핑**해 구현하는 Agent Skill입니다. 프로젝트의 기존 스타일 유무에 따라 **Greenfield(순수 M3 1:1 매핑)**와 **Brownfield(기존 스타일 보존 어댑터)** 두 트랙으로 명확히 분기하며, 하드코딩 토큰·스타일 누수를 검사하는 오프라인 정적 감사 스크립트를 동봉합니다.

| 항목 | 내용 |
|---|---|
| **스킬 버전** | `1.0.1` (`SKILL.md` `metadata.version` 기준) |
| **지원 모드** | **Greenfield** (순수 M3 1:1) · **Brownfield** (기존 스타일 보존 어댑터 / `.m3-scope` 격리) |
| **동봉 스크립트** | `scripts/audit-m3-mapping.mjs` (`detect`, `audit` — Node.js 20+ 내장 모듈 전용, 네트워크/쓰기/서브프로세스 없음) |
| **입력 / 출력** | Stitch 화면 메타데이터·`DESIGN.md`·소스 디렉터리 → 매핑 결과 + 예외 목록 + 감사 JSON/텍스트 |
| **종료 코드** | `detect`: `0` 감지 성공 · `2` 인자/경로 오류 / `audit`: `0` 통과 · `1` 위반 발견 · `2` 인자/경로 오류 |
| **테스트** | `tests/audit-m3-mapping.test.mjs` (`node:test`), `tests/acceptance-cases.md` (G1–G3, B1–B4, E1–E2) |
| **외부 의존성** | 오프라인 감사는 없음. 원격 Stitch 화면 조회 시에만 호스트 에이전트의 Stitch MCP 설정 필요 |

---

## 1. 개요: `m3.material.io` + Stitch MCP 1:1 매핑이란?

AI UI 생성기(Google Stitch)가 만든 화면을 에이전트가 코드로 옮길 때, 임의의 Hex 색상이나 들쭉날쭉한 `border-radius`를 하드코딩하지 않도록 **`m3.material.io` 공식 토큰·컴포넌트 규격을 단일 진실 원천(SSOT)으로 강제하는 Design-to-Code 파이프라인**입니다.

```mermaid
flowchart LR
  S["Google Stitch<br/>(UI 시안 · DESIGN.md)"] --> M["Stitch MCP<br/>(호스트 브릿지)"]
  M --> D["Step 0 · 모드 자동 감지<br/>(audit-m3-mapping.mjs detect)"]
  D -->|"신규 / 순수 M3 요청"| G["Track A · Greenfield<br/>Stitch -> M3 3계층 토큰 -> M3 컴포넌트"]
  D -->|"기존 스타일 / UI 라이브러리 감지"| B["Track B · Brownfield<br/>Stitch -> M3 시맨틱 역할 -> 기존 토큰/컴포넌트"]
  G --> A1["audit --mode greenfield<br/>(Hex/ColorFn/임의 Radius 0건)"]
  B --> A2["audit --mode brownfield<br/>(무스코프 M3 누수/전역 오버라이드 0건)"]
  A1 --> R["최종 리포트<br/>(매핑표 · 예외 · Diff 가드)"]
  A2 --> R
```

- **Stitch (디자인 레이어)**: 자연어·와이어프레임 기반 화면 시안 및 `DESIGN.md` 생성
- **Stitch MCP (브릿지)**: Antigravity 등 코딩 에이전트가 프로젝트 화면 구조와 토큰 메타데이터를 직접 조회
- **`m3.material.io` (기준 명세)**: Color Roles, Type Scale, Shape, Elevation/State Layer, 컴포넌트 변형 규격
- **`audit-m3-mapping.mjs` (정적 가드)**: 모드 감지 + 하드코딩 리터럴 및 브라운필드 전역 스타일 누수 차단

---

## 2. 왜 필요한가? (의미와 장단점)

| 구분 | 내용 |
|---|---|
| **핵심 의미** | ① LLM이 화면마다 제멋대로 Hex/px를 박아 넣는 **"AI Slop" 차단** · ② 디자인과 코드의 **공통 시맨틱 언어(SSOT)** 확보 · ③ 명암비 쌍(`on-*`)·포커스/호버 상태 레이어·접근성 규격 내재화 |
| **장점** | 화면이 늘어나도 디자인 드리프트가 적고 코드 리뷰 기준이 명확함 / 라이트·다크 테마 확장성이 뛰어남 / Stitch MCP 연동으로 캡처·복붙 대비 변환 오차 감소 |
| **단점·한계** | 순수 M3를 강제하면 브랜드 개성이 약해질 수 있음("구글 앱화") / 웹(React+Tailwind)은 `@material/web` 미사용 시 어댑터 계층 필요 / 복합 차트·에디터 같은 비표준 요소는 별도 예외 규칙 필요 / 초기 `DESIGN.md`·규칙 세팅 비용 존재 |

---

## 3. Greenfield vs Brownfield 한눈에 비교

| 비교 항목 | Track A · **Greenfield** (순수 M3) | Track B · **Brownfield** (기존 스타일 보존) |
|---|---|---|
| **대상 프로젝트** | 신규 앱·프로토타입, 또는 M3 전면 도입을 명시한 저장소 | Tailwind/shadcn, 사내 CSS 변수, MUI/Chakra/AntD 등 기존 스타일이 있는 프로젝트 |
| **시각 값의 원천** | `m3.material.io` 공식 토큰(`--md-sys-*`, M3 Shape/Type) | **기존 프로젝트의 토큰·테마·컴포넌트** |
| **매핑 경로** | `Stitch → M3 토큰 → M3 컴포넌트` | `Stitch → M3 시맨틱 역할 → 기존 토큰 / 기존 컴포넌트` |
| **M3에서 가져오는 것** | 시각 값 + 구조 + 상태 규격 전체 | 시맨틱 역할 계층, `on-*` 대비 쌍, Elevation 순서, 상태 레이어 규율 |
| **전역 CSS 정책** | 전용 토큰 파일(`m3-tokens.css` / `/* m3-token-definitions */`)에 `--md-ref-*`/`--md-sys-*` 정의 | `:root`, `html`, `body`, `*` 전역 블록에 `--md-sys-*` 주입 **금지** |
| **컴포넌트 정책** | 공식 M3 변형(`@material/web`, Flutter M3, Compose `material3`) 사용 | 기존 공용 컴포넌트(`Button`, `Card`, `Dialog`) 재사용 우선 |
| **기본 전략 코드** | `pure-m3-1to1` | `semantic-role-adapter` (명시 요청 시에만 `.m3-scope` 격리) |
| **감사 명령** | `audit <target> --mode greenfield` | `audit <target> --mode brownfield` + `git diff` 확인 |

---

## 4. Track A · Greenfield 상세 가이드 (신규 프로젝트 · 순수 M3 1:1 매핑)

새로 시작하는 프로젝트나 Material Design 3를 단일 디자인 시스템으로 채택한 저장소에서 사용합니다. 전체 세부 매핑표는 [`references/m3-mapping-matrix.md`](references/m3-mapping-matrix.md)에 정의되어 있습니다.

### 4.1 3계층 토큰 아키텍처 (`ref → sys → comp`)

| 계층 | 접두사 | 역할 | 예시 |
|---|---|---|---|
| **Reference** | `--md-ref-*` | 원시 팔레트·폰트 패밀리·기본 스케일 | `--md-ref-palette-primary40` |
| **System** | `--md-sys-*` | 테마 전환 가능한 시맨틱 역할 | `--md-sys-color-primary`, `--md-sys-shape-corner-medium` |
| **Component** | `--md-comp-*` | 컴포넌트 전용 바인딩 | `--md-filled-button-container-color` |

### 4.2 핵심 매핑 규칙 요약
- **Color Roles**: `primary`/`on-primary`, `primary-container`/`on-primary-container`, `surface`, `surface-container-lowest` ~ `highest`, `outline`/`outline-variant`, `error` — 반드시 `on-*` 대비 쌍과 함께 사용합니다.
- **Typography Scale**: `Display`, `Headline`, `Title`, `Body`, `Label` × `Large`/`Medium`/`Small` (총 15슬롯).
- **Shape Scale**: `0px`, `4px`, `8px`, `12px`, `16px`, `28px`, `9999px` (임의 값 예: `13px` 금지).
- **Spacing & State Layers**: 4px/8px 그리드; `hover` 8%, `focus` 10%, `pressed` 10%, `dragged` 16%, `disabled` 컨테이너 12% / 콘텐츠 38%.
- **예외 처리 프로토콜**: 차트·캔버스·특수 에디터 등 M3에 1:1 컴포넌트가 없는 요소는 임의 하드코딩 대신 시맨틱 토큰으로 컨테이너를 감싸고 **Exceptions / Non-M3 Elements** 표에 사유를 기록합니다.

### 4.3 스택별 컴포넌트 대응
- **Web (`@material/web`)**: `<md-filled-button>`, `<md-filled-tonal-button>`, `<md-outlined-text-field>`, `<md-dialog>` 등 공식 웹 컴포넌트
- **Web (CSS/Tailwind)**: M3 토큰 변수(`--md-sys-*`)를 소비하는 시맨틱 클래스
- **Flutter (`material.dart`)**: `FilledButton`, `FilledButton.tonal`, `Card.outlined`, `NavigationBar`/`NavigationRail`
- **Jetpack Compose (`material3`)**: `Button`, `FilledTonalButton`, `ElevatedCard`, `ModalNavigationDrawer`

### 4.4 실행 예시 (`assets/example-greenfield`)

```sh
node scripts/audit-m3-mapping.mjs detect assets/example-greenfield --format text
# Mode: greenfield (confidence: high)
# Recommended strategy: pure-m3-1to1

node scripts/audit-m3-mapping.mjs audit assets/example-greenfield --mode greenfield --format text
# Audit: PASS (greenfield)
# Scanned files: 2 (token files skipped for literals: 1)
# Errors: 0 · Warnings: 0
# M3 token usages: 21
```

---

## 5. Track B · Brownfield 상세 가이드 (기존 스타일 프로젝트 · 스타일 보존 매핑)

기존 Tailwind/shadcn, 사내 디자인 토큰, MUI/Chakra/AntD 등이 이미 존재하는 프로젝트에 **순수 M3 1:1 매핑을 그대로 덮어쓰면** 색상·모서리·폰트·전역 리셋이 충돌해 기존 UI가 깨집니다. 상세 플레이북은 [`references/greenfield-vs-brownfield.md`](references/greenfield-vs-brownfield.md)를 참고하세요.

### 5.1 기존 스타일을 지키는 3단계 전략

1. **전략 1 · `DESIGN.md` 역추출 동기화 (사전 예방)**
   Stitch에서 새 화면을 생성하기 **전에** 기존 저장소의 색상·폰트·반경·간격 토큰(`tailwind.config.*`, `tokens.css`, `components.json`)을 `DESIGN.md`로 추출해 Stitch에 먼저 주입합니다.
2. **전략 2 · 시맨틱 역할 어댑터 (기본 권장)**
   M3의 **구글 시각 값(보라색 팔레트/둥근 모서리)**이 아니라 **역할 계약(대비 쌍, Surface 계층, 상태 접근성)**만 빌려 기존 토큰·컴포넌트에 바인딩합니다.
   ```css
   /* Bad: 기존 프로젝트에 M3 변수 누수 */
   :root { --md-sys-color-primary: #6750a4; }

   /* Good: Stitch -> M3 시맨틱 역할 -> 기존 프로젝트 토큰 */
   .feature-card {
     background: var(--surface-card);
     color: var(--text-primary);
     border: 1px solid var(--border-subtle);
     border-radius: var(--radius-md);
   }
   .feature-card__cta {
     background: var(--brand-primary);
     color: var(--brand-on-primary);
     border-radius: var(--radius-sm);
   }
   ```
3. **전략 3 · `.m3-scope` 스코프 격리 (선택적 점진 도입)**
   사용자가 기존 앱 내부의 **특정 신규 페이지/위젯에만** 순수 M3를 명시적으로 요청한 경우에만 `:root`/`body`를 건드리지 않고 `.m3-scope { ... }` 또는 `[data-m3-scope]` 컨테이너 내부에 한정합니다. `audit-m3-mapping.mjs`는 이 블록 내부의 `--md-sys-*` 선언/사용을 허용합니다.

### 5.2 실행 예시 (`assets/example-brownfield`)

```sh
node scripts/audit-m3-mapping.mjs detect assets/example-brownfield --format text
# Mode: brownfield (confidence: high)
# Recommended strategy: semantic-role-adapter
# Signals (4):
#   - ui-dependency: tailwindcss (package.json)
#   - tailwind-config (tailwind.config.js)
#   - theme-file (tokens.css)
#   - css-custom-properties: --border-, --brand-, --radius-, --surface-, --text-

node scripts/audit-m3-mapping.mjs audit assets/example-brownfield --mode brownfield --format text
# Audit: PASS (brownfield)
# Scanned files: 2 (token files skipped for literals: 1)
# Errors: 0 · Warnings: 0
```

### 5.3 Brownfield Diff 가드 체크리스트
- [ ] 코드 수정 전 `detect` 실행 및 기존 토큰·컴포넌트 목록 인벤토리 완료
- [ ] `audit --mode brownfield` 종료 코드 `0`
- [ ] `git diff`에서 기존 전역 스타일(`globals.css`, `index.css`, `tailwind.config.*`, `tokens.css`)의 의도치 않은 변경 `0`건
- [ ] 기존 공용 컴포넌트 재사용(중복 M3 컴포넌트 생성 없음)

---

## 6. 동봉 스크립트 상세 (`scripts/audit-m3-mapping.mjs`)

| 명령 | 설명 | 종료 코드 |
|---|---|---|
| `node scripts/audit-m3-mapping.mjs detect <dir> [--format json\|text]` | `tailwind.config.*`, `components.json`, UI 라이브러리, CSS 커스텀 프로퍼티, `DESIGN.md`, M3 토큰/패키지를 스캔해 `greenfield`/`brownfield` 및 권장 전략 출력 | `0` 정상 · `2` 인자/경로 오류 |
| `node scripts/audit-m3-mapping.mjs audit <target> --mode <greenfield\|brownfield> [--allow-prefix <prefix>] [--format json\|text]` | 대상 파일/디렉터리를 정적 감사 | `0` 통과 · `1` 위반 발견 · `2` 인자/경로 오류 |

### 검사 규칙 5종

| 규칙 ID | 적용 모드 | 탐지 내용 | 예외/면제 |
|---|---|---|---|
| `hardcoded-hex` | 공통 | CSS/컴포넌트 내 원시 `#RGB`/`#RRGGBB`/`#RRGGBBAA` 리터럴 | 토큰 정의 파일, 주석, `href="#..."` / `url(#...)` URL 프래그먼트 |
| `hardcoded-color-fn` | 공통 | 원시 `rgb()`/`rgba()`/`hsl()`/`hsla()` 리터럴 | 토큰 정의 파일, `rgb(var(--...))` 형태 |
| `arbitrary-radius` | 공통 | M3 스케일(`0, 4, 8, 12, 16, 28, 9999px`) 밖의 `border-radius: Npx` 또는 Tailwind `rounded-[Npx]` | 토큰 정의 파일, `var(...)` 참조 |
| `brownfield-m3-leak` | Brownfield | 무스코프 `--md-sys-*` / `--md-ref-*` 사용·선언 | `.m3-scope` / `[data-m3-scope]` 내부, `--allow-prefix` 지정 접두사 |
| `brownfield-global-override` | Brownfield | `:root`, `html`, `body`, `*` 전역 셀렉터 내부의 `--md-sys-*`/`--md-ref-*`/`--md-comp-*` 선언 | `--allow-prefix` 지정 접두사 |

> **토큰 정의 파일 판별 기준:** 파일명이 `tokens.css`, `theme.css`, `m3-tokens.css`, `*.tokens.css/scss` 이거나 상단 600자 내에 `/* m3-token-definitions */` 주석이 포함된 파일. (리터럴 검사만 면제되며 Brownfield 전역 오버라이드 검사는 계속 수행됩니다.)

---

## 7. 디렉터리 구성

```text
skills/stitch-m3-mapping/
├── README.md                              # 스킬 상세 문서 · Greenfield/Brownfield 가이드 (이 문서)
├── SKILL.md                               # 에이전트 실행 계약 & version SSOT (1.0.0)
├── references/
│   ├── m3-mapping-matrix.md               # 3계층 토큰·Color/Type/Shape/State·스택별 컴포넌트 1:1 표
│   └── greenfield-vs-brownfield.md        # Greenfield/Brownfield 비교 및 어댑터·스코프 격리 플레이북
├── scripts/
│   ├── audit-m3-mapping.mjs               # CLI 엔트리포인트 (인자 파싱 · 출력 포맷 · detect/audit 재수출)
│   ├── detect.mjs                         # Greenfield / Brownfield 모드 자동 감지 모듈
│   ├── audit.mjs                          # 리터럴·반경·Brownfield 누수 정적 감사 모듈
│   └── rules.mjs                          # 토큰 패턴 · CSS 블록 스캐너 · 파일 탐색 헬퍼
├── assets/
│   ├── example-greenfield/                # 순수 M3 합성 픽스처 (DESIGN.md, m3-tokens.css, CardButton.css)
│   └── example-brownfield/                # 기존 Tailwind 합성 픽스처 (package.json, tailwind.config.js, tokens.css, FeatureCard.css)
└── tests/
    ├── audit-m3-mapping.test.mjs          # node:test 단위·CLI·종료 코드 회귀 테스트
    └── acceptance-cases.md                # G1–G3, B1–B4, E1–E2 행동 수용 사례
```

---

## 8. 전역 설치 및 Stitch MCP 설정

### 전역 스킬로 심볼릭 링크 등록

```sh
ln -sfn /path/to/arous-skills/skills/stitch-m3-mapping ~/.agents/skills/stitch-m3-mapping
ln -sfn /path/to/arous-skills/skills/stitch-m3-mapping ~/.claude/skills/stitch-m3-mapping
ln -sfn /path/to/arous-skills/skills/stitch-m3-mapping ~/.codex/skills/stitch-m3-mapping
ln -sfn /path/to/arous-skills/skills/stitch-m3-mapping ~/.omp/agent/skills/stitch-m3-mapping
```

### Stitch MCP 서버 연결 예시 (`mcp_config.json`)

```json
{
  "mcpServers": {
    "stitch": {
      "url": "https://stitch.googleapis.com/mcp",
      "headers": {
        "X-Goog-Api-Key": "YOUR_STITCH_API_KEY"
      }
    }
  }
}
```

> 실제 API 키는 저장소나 `SKILL.md`에 커밋하지 말고 호스트 환경의 MCP 설정에만 보관하세요. Stitch MCP가 없는 환경에서도 로컬 `DESIGN.md`와 오프라인 감사 기능은 정상 동작합니다.

---

## 9. 검증 및 회귀 테스트

```sh
node ../../scripts/check-skill-versions.mjs
node --test tests/audit-m3-mapping.test.mjs
uvx --python 3.13 --from skillevaluator skillevaluator validate . --tiers 1 -o /tmp/skillevaluator-stitch-m3/validate
uvx --python 3.13 --from skillevaluator skillevaluator quality-check . -o /tmp/skillevaluator-stitch-m3/quality
uvx --python 3.13 --from skillevaluator skillevaluator harness-check .
```

- **SkillEvaluator 검증 결과 (2026-12-25)**:
  - `validate --tiers 1`: **PASS `12/12` checks (`25` sub-checks, `0` failed, `0` incomplete)** · `SkillSpector 2.13.7` + `Gitleaks 8.30.0` 완료
  - `quality-check`: **Grade A (`100.0 / 100`)**
  - `harness-check`: **`7/7` load** (`claude-code`, `codex`, `copilot-cli`, `hermes`, `openclaw`, `opencode`, `pi`)

---

## 10. 제한 사항 및 트러블슈팅

| 증상 | 원인 | 해결 |
|---|---|---|
| Stitch MCP 도구 없음 | 호스트에 Stitch MCP 미설정 | 로컬 `DESIGN.md`/화면 명세로 진행하거나 호스트 `mcp_config.json`에 설정 |
| Brownfield가 Greenfield로 감지됨 | 토큰 파일이 특이 경로·이름에 위치 | `--mode brownfield`를 명시하고 인벤토리 단계에서 실제 토큰 경로 기록 |
| 토큰 정의 파일에 `hardcoded-hex` 오탐 | 파일명이 면제 패턴과 다름 | `*.tokens.css`로 이름 변경 또는 상단에 `/* m3-token-definitions */` 추가 |
| 의도한 M3 섬에서 `brownfield-m3-leak` | `.m3-scope` 밖에 `--md-sys-*` 선언 | `.m3-scope { ... }` / `[data-m3-scope]`로 감싸거나 `--allow-prefix --md-` 전달 |
| 정적 통과 후에도 실제 화면 대비/정렬 차이 | 정적 감사는 브라우저 렌더링을 수행하지 않음 | 실제 앱 실행/스토리북·스크린샷 QA로 시각 대비와 레이아웃 최종 검증 |

---

## 버전 관리 및 변경 이력 (`Version History`)

`SKILL.md`의 `metadata.version`이 단일 진실 원천이며 `node scripts/check-skill-versions.mjs`로 루트 [`README.md`](../../README.md)와 정합성을 검사합니다.

| 버전 | 날짜 | 변경 내용 |
|---|---|---|
| `1.0.1` | 2027-01-02 | `SKILL.md`에 Greenfield/Brownfield 부정적 전이 차단표(`## Habits to drop`) 추가 |
| `1.0.0` | 2026-12-25 | 최초 공개: Greenfield(순수 M3 1:1) / Brownfield(기존 스타일 보존 어댑터·`.m3-scope` 격리) 이원화 지침, `m3-mapping-matrix.md`·`greenfield-vs-brownfield.md` 레퍼런스, 모듈형 무의존성 `scripts/{audit-m3-mapping,detect,audit,rules}.mjs`, 합성 픽스처 2종, `node:test` 12건 및 행동 수용 사례 추가 (`SkillEvaluator` Tier 1 `12/12`, `Quality A 100.0/100`, Harness `7/7`) |
