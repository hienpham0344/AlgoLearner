package com.algolearner.platform.practice;

/** Latest terminal official result for a submission aliased as s. */
public final class ClassPracticeResultSql {
    private ClassPracticeResultSql() {}

    public static final String LATEST_TERMINAL_SUBMIT = """
                LEFT JOIN LATERAL (SELECT j.id,j.status FROM tbl_judge_job j WHERE j.submission_id=s.id AND j.mode='SUBMIT'
                              AND j.status IN ('ACCEPTED','WRONG_ANSWER','COMPILE_ERROR','RUNTIME_ERROR',
                                               'MEMORY_LIMIT_EXCEEDED','TIME_LIMIT_EXCEEDED','OUTPUT_LIMIT_EXCEEDED')
                              ORDER BY j.generation DESC,j.created_at DESC,j.id LIMIT 1) latest ON true
                """;
}
