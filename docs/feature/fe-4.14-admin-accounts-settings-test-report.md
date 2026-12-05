# FE 4.14 — Admin Accounts & Settings test report

Date: 2026-12-05. Scope: FR-ADM-001, FR-ADM-002, FR-ADM-007; GitHub #115, parent #31.

## Reviewed implementation

The existing Admin workspace already provides account search and filters, Student/Teacher creation, account and violation details, status confirmations with audit reasons, UTC+7 suspension dates, file policy editing, and a read-only live runtime list. This change gives Accounts a clearer editorial heading, replaces nested runtime cards with a compact technical ledger, and raises admin shell metadata contrast. The runtime hover movement is disabled when reduced motion is requested.

## Verification

| Check | Result |
| --- | --- |
| `node --test tests/account-api.test.mjs tests/admin-account-detail.test.mjs tests/admin-workspace.test.mjs` | 20 passed |
| `npm run typecheck` | Passed |
| `e2e/admin-accounts-settings.spec.ts` against local demo server | Passed: keyboard drawer, focus restoration, suspension reason, file policy validation/save, 390 px layout, WCAG 2.2 AA axe scan |
| `npm run build` | Passed (Vite reported existing large chunk warnings) |

The browser test also captures desktop and mobile states in `frontend/test-results/` during local runs. No horizontal page overflow was found at 390 px. The axe scan exposed low contrast in the shared Admin breadcrumb/footer; the scoped color correction passed on rerun.

## Integration boundary

No real backend was running during this test. The browser flow used the application's explicit demo mode; mutations were not persisted to the server. Backend `AdminCodeLanguageController` exposes GET only, so the live UI correctly presents code languages as read-only. The account controller currently has create, list, suspend, unsuspend, and reactivate endpoints; further account lifecycle controls require backend contract work in #30. Live MFA, 401/403/409, and persistence still require integration verification before #115 can close.
