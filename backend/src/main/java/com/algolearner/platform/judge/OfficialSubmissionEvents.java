package com.algolearner.platform.judge;

/** SQL projections of persisted submission events. */
public final class OfficialSubmissionEvents {
    private OfficialSubmissionEvents() {}

    private static final String ATTEMPTS = """
            SELECT id, submitted_at AS created_at FROM tbl_assignment_attempt WHERE submitted_at IS NOT NULL
            UNION ALL
            SELECT id, submitted_at AS created_at FROM tbl_quiz_attempt WHERE submitted_at IS NOT NULL
            """;

    private static final String SCOPED_SUBMISSIONS = """
            SELECT id, created_at FROM tbl_submission WHERE scope IN ('PUBLIC_PROBLEM', 'CLASS_PRACTICE')
            """;

    public static final String DASHBOARD = ATTEMPTS + " UNION ALL " + SCOPED_SUBMISSIONS;

    // Match code submission UUIDs across stores. Prefer the original scoped timestamp when mirrored.
    // Assignment/quiz attempts have their own event identities. CLASS_ASSIGNMENT snapshots belong to
    // the assignment attempt already counted above. Practice RUNs and judge rejudges live in other tables.
    public static final String SYSTEM_REPORT = ATTEMPTS + """
            UNION ALL
            (SELECT DISTINCT ON (id) id, created_at
            FROM (
                SELECT scoped.*, 1 AS priority FROM (
            """ + SCOPED_SUBMISSIONS + """
                ) scoped
                UNION ALL SELECT id, submitted_at, 2 FROM tbl_practice_submission
                UNION ALL SELECT id, created_at, 3 FROM tbl_judge_submission WHERE official
            ) code_submissions
            ORDER BY id, priority)
            """;
}
