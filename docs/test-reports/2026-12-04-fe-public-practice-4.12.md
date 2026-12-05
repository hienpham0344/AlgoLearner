# FE 4.12 Public Practice — verification (2026-12-04)

## Scope and SRS trace

| Requirement | Frontend evidence |
| --- | --- |
| FR-PPRC-001/002 | Public catalog and workspace are available to authenticated Student and Teacher. Solved state comes from the server's own Public Practice list; local code drafts only mark work in progress. |
| FR-PPRC-004 | A public submission history entry opens its immutable source, runtime, memory, testcase version, and rejudge history. The detail request is scoped by problem and submission ID. |
| FR-PPRC-005/006 | The catalog reads `/problems/statistics/me` and shows solved by difficulty, official submissions, acceptance rate, current streak, and highest streak. Streak is computed by the backend from Accepted official submissions in UTC+7. |
| FR-PPRC-008 | Teacher can create, edit and submit a proposal, including languages, limits, sample/hidden cases and editorial. Review status and reason remain visible. Admin can create and edit problem content from moderation. Existing moderation UI handles review, publication and reports. |

## Branches

1. `feat/fe-4.12-public-practice-solving`, based on `origin/main` (`3a2a003`), commit `54fbad4`.
2. `feat/fe-4.12-public-practice-streak-moderation`, stacked on branch 1. Review/merge branch 1 first.

## Checks

- `npm.cmd run typecheck`: passed.
- `npm.cmd run build`: passed (Vite emitted the existing large-chunk advisory).
- `npm.cmd test`: 292 passed, 0 failed.
- `node --test tests/practice.test.mjs tests/workspace-nav.test.mjs`: 11 passed, 0 failed; additional API assertions added after this run also passed in the targeted practice test.
- Browser fixture tests: public submission inspector passed (1/1, 16.8 s); Teacher proposal create, edit, unsaved-change guard, and resubmit passed (1/1, 23.8 s). Both were rerun against a separately started Vite server because Playwright's web server cleanup stalled in this environment.
- `git diff --check`: passed.

## Environment limit

The backend was not listening on port 8080, and Docker Engine access was denied in this workspace. These checks do not establish a live FE↔BE integration result. The browser tests intercept API calls with fixtures while exercising the actual routes and UI.
