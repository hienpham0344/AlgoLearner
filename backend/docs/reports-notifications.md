# Backend reports, notification targets and code languages

## Reports (SRS 4.15)

`GET /api/v1/admin/reports/export?dataset=USERS&format=csv&scope=ALL` requires an Active Admin. `format` is `csv` or `xlsx`; optional `from` inclusive and `to` exclusive are ISO-8601 UTC instants. All data is read inside one `REPEATABLE_READ` transaction. There is no UI-page truncation. The default/max row count is 10000 (`app.report.export.max-rows` may lower it); excess rows return `422 REPORT_EXPORT_LIMIT_EXCEEDED`, never a partial successful file. Unsupported datasets/scopes/formats and inverted dates return `400 INVALID_REPORT_REQUEST`. Empty valid reports contain headers only.

- `USERS`: role scope `STUDENT|TEACHER|ADMIN|ALL`; role, username, name, email, status, active violation count, created UTC; dates filter created_at.
- `CLASSROOMS`: scope `ACTIVE|ARCHIVED|ALL`; status, name, code, join mode, joining open, created/updated UTC; dates filter created_at.
- `CONTENT`: scope `COURSE|PROBLEM|ALL`; content type/title/author/publication status/review or level/activity count/updated UTC; dates filter updated_at.
- `JUDGE`: scope `CLASS_ASSIGNMENT|CLASS_PRACTICE|PUBLIC_PROBLEM|ALL`; scope, language, latest job status, submitted UTC, one row per official submission across the gateway, classroom Practice and generic Judge stacks (RUN excluded); dates filter submission created_at.

Credential columns, source code, testcase input/output and token secrets are never selected. CSV formula-like strings are escaped; XLSX strings remain text cells. This API does not mutate business data or audit history. Existing frontend export still needs a later integration change to call it.

`GET /api/v1/classrooms/{classId}/analytics` exposes the existing read-only analytics calculation to an Active owning Teacher. Other Teachers and Students are denied; Admin retains the separate `/admin/reports/classrooms/{classId}/analytics` route. The Teacher access check and calculation share a repeatable-read snapshot.

## Notifications (SRS 4.13)

New Quiz deadline reminders contain `targetType=QUIZ`, `targetId=quizId` and classroom metadata. Opening rechecks membership and target existence. Migration `V202612040004` reconstructs valid old Quiz targets only when the dedup key and existing quiz route agree, preserving notification id/read state/timestamps. Unrecoverable Quiz reminders are denied as `TARGET_NOT_FOUND` instead of being treated as SYSTEM links.

Judge/Practice official-result change listeners run in the business transaction and publish a single notification key per evaluation. Unchanged or infrastructure-error results do not send a changed-result notice. The notification contains no hidden testcase details.

## Code language administration (SRS 4.14)

`GET /api/v1/admin/code-languages` keeps its response fields. `PATCH /api/v1/admin/code-languages/{JAVA|PYTHON}` accepts `{ "enabled": true|false }`. Changes require an Active Admin and are persisted/audited atomically. Enabling requires configured isolated Docker capability; unsupported languages such as CPP return `422 UNSUPPORTED_CODE_LANGUAGE`. The policy controls admission to new jobs, not immutable executions already accepted. Migration `V202612040005` seeds Java/Python enabled, keeps browser roles without direct table permissions, and enables RLS.

## Requirement-to-test mapping

| Requirement | Regression evidence |
|---|---|
| FR-RPT-002 AC01..08,11,14 | `BackendReportCompletionTest`; `ReportPersistenceCompletionTest.databaseExportContainsAll151RecordsAndAppliesExclusiveTimeBoundary`; `httpContractsDenyNonAdminAndExposeTeacherAnalyticsAndLanguageMutation` |
| FR-RPT-002 AC07,15 | Dataset column allowlists above; all four SQL sources execute against migrated PostgreSQL in the persistence suite; explicit row-limit errors rather than partial files |
| FR-RPT-003 ownership/read-only access | `BackendReportCompletionTest.onlyActiveAdminMayExportAndTeacherAnalyticsRequiresOwner`; persistence Teacher owner/non-owner checks; existing `AdminClassAnalyticsServiceTest` supplies calculation cases |
| FR-NOT-007 AC08..10 | `NotificationServiceTest.malformedLegacyQuizReminderCannotOpenAsSystemNotification`; persistence Quiz membership-revoked/deleted-target cases |
| FR-NOT-007 legacy target data | `ReportPersistenceCompletionTest.quizTargetMigrationPreservesReadStateAndIgnoresMismatchedRoutes` |
| FR-NOT-005 rejudge-result delivery / BR-NOT dedup | `JudgeResultNotificationListenerTest`; `ReportPersistenceCompletionTest.publicJudgeResultNotifiesOnceAndRecipientCanOpenOnlyWhileProblemAvailable` |
| FR-ADM-007 AC03..06,10..12 | `CodeLanguagePolicyServiceTest`; persistence language state/audit and Admin HTTP mutation checks |

Current focused tests use PostgreSQL with isolated schemas. SQL and migration checks are not proof of production configuration or live Judge images. Provider availability is not inferred from a successful report export. Existing source lifecycle/regression suites for course/public practice/audit remain required by the backend completion gate; this change does not claim every AC in those modules has been verified.
