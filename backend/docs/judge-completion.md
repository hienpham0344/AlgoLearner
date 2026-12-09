# Judge / Class Practice completion

## Runtime and access

`app.judge.provider` defaults to `unavailable`. Only an explicit `mock` or `test` profile may instantiate the simulated provider; combining either with `prod` or `production` fails closed. Real execution uses `JUDGE_PROVIDER=docker`. A missing provider returns an infrastructure error instead of a fabricated verdict. Generic executions abandoned in JUDGING/RUNNING are marked infrastructure failures after the conservative four-hour execution budget; late completion cannot replace the result. Existing stored evaluations are not rewritten.

Java/Python enable policy is checked at admission in the generic service, legacy Practice service and persisted gateway. Disabling a language does not delete history or invalidate jobs already admitted.

The generic `/api/v1/judge` API validates published public contexts, classroom existence/status and current membership/ownership. Classroom context IDs refer to an existing Practice in either existing Practice stack, or a CODE question in `tbl_assignment_question`. Student Assignment execution must use the Assignment attempt routes: the generic request lacks attempt context and is rejected. Teacher preview RUN remains allowed; only students can create official classroom submissions; Teacher public practice follows the public module policy. Current owning teachers retain authorized history reads after archive.

## Function/Method

Authoring DTOs add optional `functionSpec`:

```json
{"name":"solve","parameterTypes":["INT_ARRAY"],"returnType":"INT"}
```

Supported scalar types are `INT`, `LONG`, `DOUBLE`, `BOOLEAN`, `STRING`, and one-dimensional `*_ARRAY`. Signatures allow at most 16 parameters, ASCII identifiers and no Java/Python keywords. Function testcase input is exactly `{"args":[...]}`; expected output is one JSON value of the return type. Values are non-null; arrays have at most 10000 entries. Doubles must be finite and compare numerically without an implicit tolerance. Additional stdout makes the JSON result invalid. Existing byte/time/output limits still apply.

Java submits a `Solution` class with an instance method of the configured name. Python submits a top-level function. The trusted generated adapter is compiled/executed with the supplied source inside Docker only. No runtime dependency download, reflection-based class loading from metadata, host execution or source-signature guessing is used. The Java adapter includes a restricted JSON codec; Python uses its standard library.

An omitted spec on `FUNCTION_METHOD` uses the existing template default `solve(INT_ARRAY) -> INT`. `STANDARD_IO` remains unchanged. Existing Function/Method testcase data is not converted; invalid legacy cases require an author to correct configuration. Signatures, testcase data and limits are captured per execution/evaluation. Historical format/signature data that was never saved is not fabricated.

Custom-input RUN uses an explicit trusted `CodeEvaluationRequest.customRun` flag. It requires exactly one sample case with a null expected output; a null expected output without this flag remains invalid. SUBMIT and rejudge reject the flag. The gateway persists it for worker execution and idempotency, applies the same five-RUN-per-minute quota, and creates no official submission. A successful custom execution returns stdout under FULL_DETAILS without comparing an expected answer; compiler/runtime/resource errors retain their normal verdicts. Function/Method custom input still satisfies the configured typed signature. Both older request constructors and persisted payloads without the flag default to ordinary testcase comparison.

## Append-only Practice evaluations

```mermaid
erDiagram
    tbl_classroom_practice ||--o{ tbl_practice_submission : contains
    tbl_practice_submission ||--o{ tbl_practice_evaluation : evaluates
    tbl_practice_submission ||--o| tbl_practice_completion : establishes
```

`GET /api/v1/classrooms/{classroomId}/practices/{practiceId}/submissions/{submissionId}/evaluations` returns paginated evaluation history. Students see only their own aggregate history; staff additionally receive internal testcase/configuration/details. Existing submission responses remain the current official projection.

Migration `V202612040002` adds evaluation history, a monotonic sequence, and a durable rejudge lease on each submission. The baseline records only the result still available in the old submission; unavailable historical testcase/configuration data remains null. A trigger prevents rewriting/deleting completed evaluations. The same migration is present in both Flyway tracks.

Rejudge reserves a token in a short transaction, executes outside any database transaction, then rechecks access/version/token under the existing Practice lock. Only one active rejudge is admitted per submission (`409` otherwise). A 60-minute lease bounds abandoned reservations. The reserved plan, requesting actor and request start are persisted before execution. Scheduler recovery and lease takeover append a FAILED evaluation from this frozen plan before releasing/replacing the lease; they never substitute the current mutable testcase data. Late results with a replaced token cannot overwrite the official result. Failure appends a failed evaluation and releases the lease while preserving the official result. Completion is reconciled from current official Accepted submissions: it is removed only when none remain and otherwise points to the earliest remaining Accepted submission. Practice remains ungraded.

A valid result change emits `PracticeSubmissionResultChangedEvent`; the generic Judge emits the public `SubmissionResultChangedEvent` with evaluation/context metadata. Consumers execute inside the official-result transaction and deduplicate by evaluation ID.

## Verification

Focused tests: `JudgeExecutionConfigurationTest`, `JudgeFunctionSpecTest`, `JudgeAccessPolicyTest`, `JudgeServiceTest`, `JudgeSubmissionProcessorTest`, `JudgeScoringPrivacyTest`, `PracticeServiceTest`, `PracticePostgresTest`, `PracticeEvaluationMigrationTest`, `PracticeJudgeAdapterTest`, `ClassPracticeCustomRunTest`, `DockerJudgeExecutionPortTest`, `DockerSandboxLifecycleTest`.

Actual Docker tests are opt-in with `JUDGE_DOCKER_LIVE=true`, `JUDGE_LIVE_JAVA_IMAGE` and `JUDGE_LIVE_PYTHON_IMAGE` set to preloaded immutable image digests. `FunctionMethodDockerLiveTest` executes both adapters/languages and verifies typed JSON/string/array behavior, custom stdin/function output, isolation and error verdicts. Integration tests require the dedicated `TEST_DB_*` database ending in `_test`; they never use the application `.env`.

## SRS traceability (backend scope)

Raw source counts: 4.8 has **4 FR / 41 AC**; 4.9 has **10 FR / 92 AC**. The following map groups AC ranges to concrete assertion families. A mapping is not a claim every AC has passed; use the final snapshot test reports for execution evidence. UI warning/confirmation criteria remain frontend integration responsibilities and are not certified by backend tests.

| Requirement / AC | Backend assertions and test evidence |
|---|---|
| FR-PRC-001 AC01–03,07–09 | `PracticeServiceTest.tcPrc1001_create`, ungraded/deadline rejection and owner/IDOR cases; `PracticeApiTest` authoring/error contracts. |
| FR-PRC-001 AC04–06 | `PracticeServiceTest.tcPrc0101_run`, `tcPrc0102_submit`, RUN persistence/attempt invariants; `PracticePostgresTest.parallelAcceptedSubmissionsNeitherHoldConnectionsWhileJudgingNorBreakCompletion`. |
| FR-PRC-002 AC01–10 | `PracticeServiceTest.tcPrc1002_lessonLink`, unavailable/read-only/nonmember/suspended cases; `PracticeApiTest` role matrix; `JudgeLessonAccessIntegrationTest` both stack lesson restrictions; authorized history retained after archive. |
| FR-PRC-003 AC01–10 | Completion own-student/own-practice tests, `PracticePostgresTest.rejudgeRemovesCompletionOnlyWhenNoOfficialAcceptedSubmissionRemains`; Practice remains excluded from gradebook catalogs. |
| FR-PRC-004 AC01–12 | `PracticeServiceTest` versioning/history/privacy and rejudge cases; `PracticeApiTest` hidden output sentinel; `PracticePostgresTest` immutable evaluations and failure preservation. |
| FR-JDG-001 AC01–07 | `JudgeFunctionSpecTest`, `JudgePolicyTest`, allowed-language tests and `FunctionMethodDockerLiveTest` Java/Python execution. Architecture extension is represented by `JudgeExecutionPort` and `JudgeGateway`; no third runtime is claimed. |
| FR-JDG-002 AC01–08 | `JudgeExecutionConfigurationTest`, `JudgeSubmissionProcessorTest` infrastructure failure; `PracticeJudgeAdapterTest` rejects inconsistent/null/false-Accepted provider output; `JudgePersistenceTest` leases/retries/idempotency. |
| FR-JDG-003 AC01–07 | `DockerJudgeExecutionPortTest`, `DockerSandboxLifecycleTest` hardening flags and cleanup; actual network/nonroot/read-only test in `FunctionMethodDockerLiveTest`. These tests do not certify resistance to every kernel/container escape. |
| FR-JDG-004 AC01–10 | Resource-limit authoring/controller tests, snapshot fields and configured-memory command assertion; actual TLE/MLE tests in `FunctionMethodDockerLiveTest`. |
| FR-JDG-005 AC01–09 | Verdict-mapping/provider validation tests; actual Accepted/WA/CE/RE/TLE/MLE execution tests; `JudgeScoringPrivacyTest` and feedback-specific assertions. |
| FR-JDG-006 AC01–08 | `JudgeFunctionSpecTest` typed values/validation/strict JSON, `PracticeApiTest.functionAuthoringRejectsStandardIoCasesThatDoNotMatchTheSignature`, actual Java/Python signatures/string-array adapter tests, unchanged Standard-I/O paths. |
| FR-JDG-007 AC01–10 | Sample/custom RUN tests in service/adapter/API suites; no official rows or completion; `JudgePersistenceTest` RUN quotas and separation; context policy rejects bypassing Assignment attempts. |
| FR-JDG-008 AC01–09 | Full testcase/snapshot and queued submission tests, owner/role checks; gateway persistence and Assignment/public module integration tests cover module-specific admission. |
| FR-JDG-009 AC01–10 | `JudgeServiceTest.testStatusFeedbackNeverExposesActualOrHiddenExpectedOutput`, `JudgePolicyTest.hiddenDetailsRequireExplicitPermissionEvenFullFeedback`, `JudgeScoringPrivacyTest`, Practice API hidden sentinel. |
| FR-JDG-010 AC01–04,07–14 | Immutable version/evaluation tests, `PracticeEvaluationMigrationTest`, `PracticePostgresTest` concurrency/outage/crash recovery; `JudgeServiceTest` initial-official and duplicate-rejudge guards; `JudgeSubmissionProcessorTest` stale failure and append-only official switch; notification/audit integration tests in the notification package. |
| FR-JDG-010 AC05–06 | Backend exposes version identity and an explicit rejudge choice on testcase publication; displaying the warning and collecting confirmation requires the existing frontend integration and is outside this backend-only change. |
