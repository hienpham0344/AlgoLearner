# FE 4.14 — Admin Moderation test report

Date: 2026-12-05. Scope: FR-ADM-004, FR-ADM-005; GitHub #116, parent #31. The Content & Reviews refinement from #114 was ported as a separate Admin-only commit onto `main`; no Public Practice 4.12 commits are included.

## Reviewed implementation

The existing workspace already separates Course, Problem, and Report queues and presents the source content and evidence in review drawers. Review status and publication status are independent. Changes Requested and Rejected decisions validate a reason; approval does not publish unless the explicit publish action is chosen. Reports expose Open, In Review, Resolved, and Rejected.

This change makes the Reports tab show the actual total from API pagination instead of counting only active reports on the loaded page. The live report search/status controls now explicitly say that they filter the current page, matching the backend list contract. Admin shell metadata contrast was raised without adding a new visual system.

## Verification

| Check | Result |
| --- | --- |
| `node --test tests/account-api.test.mjs tests/admin-workspace.test.mjs` | 11 passed |
| `npm run typecheck` | Passed |
| `e2e/admin-content-reviews.spec.ts` against local demo server | Passed before decision-flow extension: three queues, search, drawer inspection, required reason, 390 px layout, WCAG 2.2 AA axe scan |
| Extended decision and report triage E2E under repository Playwright configuration | Passed after changing branch base to `main` (1 test, 35.1 s) |
| `npm run build` | Passed after the branch was based on `main` (Vite reported existing large chunk warnings) |

Local browser runs capture the queue, problem decision, report evidence, and mobile list in `frontend/test-results/`. No horizontal page overflow was found at 390 px. The axe scan exposed low contrast in the shared Admin breadcrumb/footer; the scoped color correction passed on rerun.

## Integration boundary

No real backend was running during this test. Demo mutations and evidence inspection do not establish live API persistence or authorization behavior. The report list endpoint currently has page/size only; global server-side report search and status filtering require a backend contract in #30. Live 401/403/409, evidence access, cache invalidation, and review decision persistence still require integration verification before #116 can close.
