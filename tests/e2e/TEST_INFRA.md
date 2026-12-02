# E2E Test Infrastructure — Campus Lost & Found (Apple Design Redesign)

## 1. Architecture & Isolation Guarantees

The E2E suite under `tests/e2e/` is an **opaque-box, requirement-driven browser test suite** built with **zero external npm dependencies**. It exercises the production-built Vite SPA (`dist/`) served by the real Express 5 + `node:sqlite` + WebSocket backend (`server/app.ts`) inside real headless Google Chrome or Microsoft Edge over the Chrome DevTools Protocol (CDP).

### Components
| File | Responsibility |
|---|---|
| `tests/e2e/cdp.mjs` | Zero-dependency CDP browser driver using Node 24 built-in `WebSocket` and `fetch`. Discovers Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`) or Edge (`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`), launches `--headless=new --remote-debugging-port=0`, creates isolated `Target.createBrowserContext` pages, supports media/viewport emulation, React 19 native-setter input fills, file uploads (`DOM.setFileInputFiles`), mouse/keyboard dispatch, console/page error capture, and bulletproof Windows teardown (`taskkill.exe` + retry `fs.rmSync`). |
| `tests/e2e/harness.mjs` | Programmatically registers `tsx/esm/api` (`register()`) so plain `node` executes `server/app.ts` and `server/db.ts` directly. Starts an ephemeral `127.0.0.1:0` server (`port !== 3001`) under `NODE_ENV=test` (bypassing rate-limiter interference and enabling `preview_reset_token`), mounts `dist/` static + SPA fallback, isolates SQLite DB & uploads in `os.tmpdir()`, exposes `resetDb()` (FK-safe 15-table truncate + re-seed + uploads cleanup), and destroys tracked TCP/WS sockets on `close()`. |
| `tests/e2e/helpers.mjs` | Shared constants (`SEEDED_ACCOUNTS`, `VIEWPORTS`), UI auth helpers (`login`, `loginWithQuickFill`, `logout`, `getCurrentUser`), theme inspection (`getThemeState`), binary image fixture generators (`createTestPngFile`, `createTestJpegFile`), and Apple HIG / WCAG 2.1 verification utilities (`contrastRatio`, `checkElementContrast`, `assertNoHorizontalOverflow`, `assertMinHitTarget`, `assertNoContentBackdropBlur`, `assertFocusVisible`, `assertNoErrors`, `waitForToast`, `waitForApiResponse`, `waitForWebSocketReady`). |
| `tests/e2e/runner.mjs` | CLI test runner supporting tier selection, regex/substring filtering, JSON output, signal cleanup (`SIGINT`/`SIGTERM`), and per-tier / per-feature summary reporting. |
| `tests/e2e/smoke.mjs` | 6 end-to-end smoke checks verifying ephemeral server health, `prefers-color-scheme` + theme toggle + WCAG contrast, seeded auth + protected routes, multi-context isolation, mobile `375x812` layout + `>=44x44px` hit targets, and real PNG file upload + clean teardown. |

### Isolation Guarantees
- **Port isolation**: Always binds `127.0.0.1:0`; port `3001` is never occupied or touched.
- **Data isolation**: Never reads or writes `server/data/` or `server/uploads/`. All SQLite files (`campus_lf.db`, `-wal`, `-shm`) and uploaded images live in `os.tmpdir()/campus-lf-e2e-*`.
- **Browser isolation**: Each `newPage()` uses its own `browserContextId` (`Target.createBrowserContext`) and each `launchBrowser()` uses its own `os.tmpdir()/campus-lf-cdp-*` profile directory.
- **Deterministic teardown**: `runner.mjs` registers `SIGINT` and `SIGTERM` cleanup hooks; `harness.mjs` destroys raw `connection` sockets so open `/ws` WebSockets never hang teardown.

---

## 2. Prerequisites & Runner CLI

### Prerequisites
Build the frontend bundle before running E2E tests whenever `src/` or `index.html` changes:
```powershell
npm.cmd run build
```

### Runner CLI
```powershell
node tests/e2e/runner.mjs [--tier=1|2|3|4|smoke|all] [--filter=<pattern>] [--json] [--browser=chrome|edge]
```

| Flag | Behavior |
|---|---|
| `--tier=smoke` | Runs `tests/e2e/smoke.mjs`. |
| `--tier=1` | Runs `tests/e2e/tier1-features.mjs` (exits non-zero if missing). |
| `--tier=2` | Runs `tests/e2e/tier2-boundaries.mjs` (exits non-zero if missing). |
| `--tier=3` | Runs `tests/e2e/tier3-combinations.mjs` (exits non-zero if missing). |
| `--tier=4` | Runs `tests/e2e/tier4-scenarios.mjs` (exits non-zero if missing). |
| `--tier=all` | Default. Runs `smoke.mjs` plus all existing tier modules (`1`–`4`). |
| `--filter=<pattern>` | Case-insensitive substring match against `id`, `tier`, `feature`, and `name`. |
| `--json` | Emits machine-readable JSON report to `stdout` with per-tier & per-feature counts. |
| `--browser=chrome\|edge` | Selects browser binary explicitly (defaults to `CHROME_PATH` -> Chrome -> Edge). |

Exit code is `0` if and only if at least one test executed and all executed tests passed.

---

## 3. Test Case Contract

Every tier module (`smoke.mjs`, `tier1-features.mjs`, `tier2-boundaries.mjs`, `tier3-combinations.mjs`, `tier4-scenarios.mjs`) exports:

```js
export const tests = [
  {
    id: 'T1-F1-01',       // Unique stable test identifier
    tier: '1',            // 'smoke' | '1' | '2' | '3' | '4'
    feature: 'F1',        // 'F1'..'F13' (or primary feature for Tier 3/4)
    name: '...',          // Behavior-oriented requirement description
    run: async (ctx) => { // Async test function receiving runner context
      // ctx: { baseUrl, port, server, browser, newPage, resetDb, launchBrowser, startTestServer, registerCleanup, helpers }
    },
  },
];
```

---

## 4. Feature Matrix (F1–F13) & Coverage Thresholds

### Coverage Targets
| Tier | File | Scope | Minimum Threshold |
|---|---|---|---:|
| Smoke | `tests/e2e/smoke.mjs` | Infrastructure, CDP, harness, auth, theme, mobile, upload, teardown | **>= 6** (implemented: 6) |
| Tier 1 | `tests/e2e/tier1-features.mjs` | Positive & core functional verification across all 13 features (`>= 5` tests/feature) | **>= 65** |
| Tier 2 | `tests/e2e/tier2-boundaries.mjs` | Boundary, negative, error-recovery, HIG/WCAG, reduced-motion/transparency, high-contrast (`>= 5` tests/feature) | **>= 65** |
| Tier 3 | `tests/e2e/tier3-combinations.mjs` | Pairwise feature, role, theme, viewport, and media interactions (`>= 1` test/feature) | **>= 13** (target: `>= 14`) |
| Tier 4 | `tests/e2e/tier4-scenarios.mjs` | Multi-step, multi-user, real-time end-to-end campus workflows | **>= 7** |
| **Total (Tiers 1–4)** | — | Full requirement-driven suite | **>= 150** |

### Per-Feature Mapping (`PROJECT.md § Feature Inventory`)
| ID | Feature | Tier 1 Focus (>= 5/feat) | Tier 2 Focus (>= 5/feat) | Tier 3 & 4 Integration |
|---|---|---|---|---|
| **F1** | OS System Appearance Default & Theme Switching | `'system'` default (`light dark` meta), dark/light OS media tracking, header toggle, Profile 3-way `SegmentedControl`, reload persistence | Invalid/corrupt `localStorage('color-scheme')` recovery, rapid toggle stability, high-contrast + dark mode interaction, cross-tab/context isolation | Pairwise w/ mobile/desktop & WCAG contrast; Scenario persistence |
| **F2** | Apple HIG Token System, Typography & Accessibility | Light & dark WCAG AA contrast (`>=4.5:1` / `>=3:1`), `.tabular-nums` alignment, `>=12px` captions, `>=16px` input font-size, `:focus-visible` rings | `prefers-reduced-motion: reduce`, `prefers-reduced-transparency: reduce`, `prefers-contrast: more`, `375x812` zero overflow, `>=44x44px` hit targets | Pairwise w/ F3/F4/F5; Scenario accessibility sweep |
| **F3** | Two-Layer Liquid Glass & Toast Feedback | Floating chrome `.liquid-glass*` (header, bottom bar, popovers, toasts), opaque `.surface-card` content layer, toast show & dismiss | `assertNoContentBackdropBlur` on cards/tables/bubbles, toast hover/focus timer pause, multiple stacked toasts, reduced-transparency fallback | Pairwise w/ F1/F4; Scenario toast feedback on claim/return |
| **F4** | Navigation Shell & Notifications Chrome | Desktop nav links (`1440x900`), mobile bottom bar 5 distinct icons (`375x812`), mobile drawer open/close, notifications popover mark-read, footer links | Notifications popover `Escape` & backdrop dismiss, mobile bottom sheet presentation, unread badge `99+` / count sync, unauth redirect from guarded routes | Pairwise w/ F1/F8/F12; Scenario multi-user alert navigation |
| **F5** | Shared UI Primitives, Badges, Cards & Uploader | `Button` variants (`primary`, `navy`, `secondary`, `tinted`, `danger-outline`), `SegmentedControl`, `SwitchToggle`, `SearchField`, `ModalDialog`, `ConfirmDialog`, `PhotoUploader` | `ModalDialog` mobile bottom sheet + `Escape` close, `ConfirmDialog` single close path (no extra `X`), `PhotoUploader` max-files & invalid-MIME rejection, `ItemCard` zero blur | Pairwise w/ F7/F9/F10; Scenario photo upload + custody card |
| **F6** | Home Page Discovery & Custody Ledger | Announcements banner, Front Desk hero CTA routing, Scoped Search Console (`Found`/`Lost`), Campus Custody Ledger `tabular-nums`, category chips, recent grids | Empty search query routing, category chip toggle reset, dark-mode announcement contrast, `375x812` hero & ledger stacking | Pairwise w/ F7; Scenario finder-to-searcher discovery |
| **F7** | Found & Lost Feeds | `/found` & `/lost` feeds, `SegmentedControl` status tabs (`All`, `Active`, `Claim Pending`, `Returned`), `SearchField` w/ Clear, category/location/date/sort filters | URL query param round-trip on reload, empty-result state & Reset Filters CTA, date-range boundary filtering, mobile filter collapse | Pairwise w/ F6/F10; Scenario filtered feed claim flow |
| **F8** | Auth & Profile Pages | Login (manual & quick-fill), Signup w/ domain indicator, Forgot/Reset Password (`preview_reset_token` under `NODE_ENV=test`), Profile edit & avatar upload | Invalid credentials alert, suspended user login block, duplicate email signup rejection, expired/mismatched reset token, `>=44x44px` auth links | Pairwise w/ F1/F4; Scenario signup -> forgot -> reset -> login |
| **F9** | Report Found & Lost Workflows | 3-step Report Found & Report Lost creation, distinguishing features, collection/reward fields, Live Custody Card Preview & checklist updates, edit mode | Missing photo inline error on Found submit, short title/description validation, multi-photo cover selection & removal, date boundary validation | Pairwise w/ F5/F10; Scenario full report -> custody edit -> return |
| **F10** | Found & Lost Item Detail & Custody Verification | Gallery switching, Chain-of-Custody stepper, Private Verification Vault masking (non-owner vs owner), Claim submit/Q&A/approve/reject/withdraw, Mark Returned/Recovered, Safety Report modal | Duplicate claim prevention, self-claim guard, unauthorized edit/delete protection, archive vs delete `ConfirmDialog`, claim withdrawal recovery | Pairwise w/ F11/F12; Scenario full Custody & Claim lifecycle |
| **F11** | My Reports Dashboard | 4-tab `SegmentedControl` (`My Found`, `My Lost`, `Claims to Review`, `My Submitted Claims`), quick return/recover actions, status badges | Empty tab states, tab switching persistence/counts, owner mark-returned modal/confirm flow, unauthenticated redirect | Pairwise w/ F10/F12; Scenario owner & claimant dashboards |
| **F12** | Real-Time Messaging & Notifications | Split-pane WS inbox/thread, live message delivery across two contexts, read receipts, Collection Details Pass modal, Block/Report chat, Notifications `All`/`Unread` + `SwitchToggle` prefs | Blocked user message rejection, empty message guard, WS reconnection/page reload persistence, notification preference toggles persisting across reload | Pairwise w/ F4/F10; Scenario real-time 2-user chat & handover |
| **F13** | Admin & Safety Console | Role-gated 6-tab console (Overview proportional bars, Reports moderation, Users verify/mod/suspend, Moderation queue flag/resolve, Taxonomy category/location toggles, Announcements) | Non-admin `/admin` access denial, `.responsive-table` horizontal scroll containment on mobile, self-suspension guard, inactive category/location `SwitchToggle` behavior | Pairwise w/ F8/F10; Scenario safety report -> admin suspend & resolve |

---

## 5. Tier 4 End-to-End Scenarios Plan (`>= 7` Scenarios)

1. **T4-01 — Full Found Item Custody & Claim Verification Lifecycle (2 Users + WS)**:
   Maya uploads a real PNG and publishes a Found item with `private_verification_details`; Liam receives the alert, inspects the detail page (confirming vault details are masked), submits a claim; Maya requests clarification (Q&A), Liam answers, Maya approves the claim, exchanges a live WS message + Collection Details Pass, and marks the item Returned (verifying Chain-of-Custody stepper & `returned` badge across `/found` and `/my-reports`).
2. **T4-02 — Lost Item Reporting, Finder Contact & Recovery Flow**:
   Liam reports a Lost item with distinguishing features and reward info, filters `/lost` to verify it appears, Maya contacts Liam via `/lost/:id` opening a real-time conversation, Liam marks the item Recovered on `/my-reports` / `/lost/:id` and verifies status propagation.
3. **T4-03 — Auth Lifecycle: Signup, Domain Validation, Forgot & Reset Password, Profile Update**:
   New `@crestview.edu` user signs up, uploads a JPEG avatar and updates department/theme preference on `/profile`, logs out, triggers `/forgot-password` (using `preview_reset_token`), resets password on `/reset-password`, and logs in with the new password.
4. **T4-04 — Real-Time Messaging, Collection Pass, Block & Safety Report Moderation**:
   Two concurrent contexts exchange live WS messages, send a Collection Details Pass, one user blocks the conversation and files a Safety Report; Admin reviews and resolves the report in `/admin` and verifies blocked messaging is enforced.
5. **T4-05 — Admin Governance: User Verification/Suspension, Taxonomy & Campus Announcement**:
   Admin (`security.desk@crestview.edu`) toggles a category inactive via `SwitchToggle`, publishes a live warning announcement visible on `/` for other users, suspends a test user (confirming active session rejection on login), and restores the user.
6. **T4-06 — Mobile-First (`375x812`) Dark Mode & Reduced-Motion Full User Journey**:
   Under `colorScheme: 'dark'` and `reducedMotion: 'reduce'` at `375x812`, user navigates via Mobile Bottom Bar & Mobile Drawer, searches `/found`, opens a mobile bottom-sheet `ModalDialog`, checks notifications sheet (`Escape` close), and passes zero-overflow + `>=44x44px` hit-target + WCAG AA contrast assertions on every visited route.
7. **T4-07 — Notification Preferences & Category Watch Filtering**:
   User disables `found_item_alerts` and selects specific watched categories via `SwitchToggle` on `/notifications`, reloads to confirm persistence, another user publishes a new Found item, and notification behavior reflects preferences cleanly.
