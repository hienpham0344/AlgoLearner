# Shared learner folio

The public profile at `/u/:username` uses an English, vertically arranged learner
folio. Preserve its white rounded sheet, warm paper underlay, angled charcoal
backing, contour artwork, typography, and grayscale palette. The streak flame is
the only colored accent.

The public API remains `GET /api/v1/users/{username}/profile`. In accordance with
SRS FR-PRO-002, it exposes only username, avatar, short bio, solved count, and
current/highest streak. The overview uses those public totals. Milestones show
the greatest reached threshold from the solved count and highest streak; they
are summaries, with no invented event dates or problem titles.

Daily activity and course progress have explicit unavailable states because the
public contract does not expose them. Do not populate them with the signed-in
visitor's dashboard, demo activity, or inferred history. Display names, course
counts, difficulty breakdowns, and language preferences are not in this contract.

Private, suspended, deactivated, and unknown profiles retain the same unavailable
screen. Copy-link failures provide visible feedback. The layout supports narrow
screens and reduced motion, with an expanded loading skeleton.

Focused verification from `frontend`:

```bash
npm run typecheck
npx playwright test e2e/public-profile.spec.ts e2e/profile-preview-overflow.spec.ts
```
