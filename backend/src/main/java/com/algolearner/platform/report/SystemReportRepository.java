package com.algolearner.platform.report;

import static com.algolearner.platform.judge.OfficialSubmissionEvents.SYSTEM_REPORT;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@Profile("!mock")
class SystemReportRepository {
    private static final String USERS = """
            SELECT a.id AS row_id, a.role, a.username,
                   COALESCE(NULLIF(btrim(a.full_name), ''), a.username) AS full_name, a.email,
                   CASE WHEN a.status = 'ACTIVE' AND a.login_locked_until > :now
                        THEN 'TEMPORARILY_LOCKED' ELSE a.status END AS status,
                   COALESCE(v.total, 0) AS active_violation_count, a.created_at
            FROM tbl_account a
            LEFT JOIN (
                SELECT target_account_id, count(*) AS total FROM tbl_account_violation
                WHERE revoked_at IS NULL GROUP BY target_account_id
            ) v ON v.target_account_id = a.id
            """;

    private static final String CLASSROOMS = """
            SELECT id AS row_id, status, name, class_code, join_mode, joining_open, created_at,
                   COALESCE(updated_at, created_at) AS updated_at
            FROM tbl_classroom
            """;

    private static final String CONTENT = """
            SELECT c.id AS row_id, 'COURSE' AS content_type, c.title,
                   a.username AS author, c.status AS publication_status, c.level AS review_or_level,
                   COALESCE(u.total, 0) || ' lessons · ' || COALESCE(q.total, 0) || ' quizzes' AS activity_metric,
                   COALESCE(c.updated_at, c.created_at) AS updated_at
            FROM tbl_public_course c JOIN tbl_account a ON a.id = c.author_id
            LEFT JOIN (
                SELECT course_id, count(*) AS total FROM tbl_public_course_unit
                WHERE removed_at IS NULL GROUP BY course_id
            ) u ON u.course_id = c.id
            LEFT JOIN (
                SELECT course_id, count(*) AS total FROM tbl_public_course_quiz
                WHERE removed_at IS NULL GROUP BY course_id
            ) q ON q.course_id = c.id
            UNION ALL
            SELECT p.id, 'PROBLEM', r.title, a.username, p.status,
                   concat_ws(' · ', p.review_status, r.difficulty),
                   to_char(COALESCE(s.total, 0), 'FM9,999,999,999,999,999,990') || ' submissions',
                   COALESCE(p.updated_at, p.created_at)
            FROM tbl_public_problem p
            JOIN tbl_problem_revision r ON r.id = p.current_revision_id
            JOIN tbl_account a ON a.id = p.author_id
            LEFT JOIN (
                SELECT resource_id, count(*) AS total FROM tbl_submission
                WHERE scope = 'PUBLIC_PROBLEM' GROUP BY resource_id
            ) s ON s.resource_id = p.id
            """;

    private static final String JUDGE = """
            SELECT bucket AS row_id,
                   replace(to_char(greatest(bucket, bounds_window.local_start),
                                   CASE WHEN :interval = 'month' THEN 'Mon YY' ELSE 'DD/MM' END),
                           'Sep ', 'Sept ') AS period,
                   greatest(bucket, bounds_window.local_start) AT TIME ZONE INTERVAL '+07:00' AS starts_at,
                   least(bucket + bounds_window.step, bounds_window.local_end) AT TIME ZONE INTERVAL '+07:00' AS ends_at,
                   COALESCE(grouped.submissions, 0) AS official_submission_count,
                   COALESCE(grouped.students, 0) AS student_created_count,
                   COALESCE(grouped.classrooms, 0) AS classroom_created_count
            FROM (
                SELECT CAST(:from AS timestamptz) AT TIME ZONE INTERVAL '+07:00' AS local_start,
                       CAST(:to AS timestamptz) AT TIME ZONE INTERVAL '+07:00' AS local_end,
                       CASE :interval WHEN 'day' THEN interval '1 day'
                                      WHEN 'week' THEN interval '1 week' ELSE interval '1 month' END AS step
            ) AS bounds_window
            CROSS JOIN LATERAL generate_series(date_trunc(:interval, bounds_window.local_start),
                                               bounds_window.local_end, bounds_window.step) AS buckets(bucket)
            LEFT JOIN (
                SELECT date_trunc(:interval, created_at AT TIME ZONE INTERVAL '+07:00') AS period_start,
                       count(*) FILTER (WHERE metric = 'SUBMISSION') AS submissions,
                       count(*) FILTER (WHERE metric = 'STUDENT') AS students,
                       count(*) FILTER (WHERE metric = 'CLASSROOM') AS classrooms
                FROM (
                    SELECT created_at, 'SUBMISSION' AS metric FROM (
            """ + SYSTEM_REPORT + """
                    ) official
                    UNION ALL SELECT created_at, 'STUDENT' FROM tbl_account WHERE role = 'STUDENT'
                    UNION ALL SELECT created_at, 'CLASSROOM' FROM tbl_classroom
                ) events
                WHERE created_at >= :from AND created_at < :to
                GROUP BY period_start
            ) grouped ON grouped.period_start = bucket
            WHERE bucket < bounds_window.local_end
            """;

    private final NamedParameterJdbcTemplate jdbc;

    SystemReportRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    long count(SystemReportQuery query, Instant now) {
        var source = source(query, now);
        return jdbc.queryForObject("SELECT count(*)" + source.sql(), source.params(), Long.class);
    }

    List<Map<String, Object>> rows(SystemReportQuery query, Instant now, long offset, int limit) {
        var source = source(query, now);
        source.params().addValue("offset", offset).addValue("limit", limit);
        var columns = query.type().columns;
        String projection = columns.stream().map(SystemReportQuery::sqlColumn).collect(Collectors.joining(", "));
        return jdbc.query("SELECT " + projection + source.sql() + " ORDER BY " + query.orderBy()
                + " LIMIT :limit OFFSET :offset", source.params(), (rs, rowNumber) -> {
            var row = new LinkedHashMap<String, Object>();
            for (int i = 0; i < columns.size(); i++) {
                Object value = rs.getObject(i + 1);
                if (value instanceof Timestamp timestamp) value = timestamp.toInstant();
                if (value instanceof OffsetDateTime timestamp) value = timestamp.toInstant();
                row.put(columns.get(i), value);
            }
            return row;
        });
    }

    private static Source source(SystemReportQuery query, Instant now) {
        var params = new MapSqlParameterSource().addValue("now", Timestamp.from(now));
        String projection = switch (query.type()) {
            case USERS -> USERS;
            case CLASSROOMS -> CLASSROOMS;
            case CONTENT -> CONTENT;
            case JUDGE -> JUDGE;
        };
        var sql = new StringBuilder(" FROM (").append(projection).append(") report_rows WHERE true");
        if (query.from() != null) params.addValue("from", Timestamp.from(query.from()));
        if (query.to() != null) params.addValue("to", Timestamp.from(query.to()));
        if (query.type() == SystemReportQuery.Type.JUDGE) {
            params.addValue("interval", query.interval());
        } else {
            String column = SystemReportQuery.sqlColumn(query.type().dateKey);
            if (query.from() != null) sql.append(" AND ").append(column).append(" >= :from");
            if (query.to() != null) sql.append(" AND ").append(column).append(" < :to");
        }
        if (query.scope() != null) {
            sql.append(" AND ").append(SystemReportQuery.sqlColumn(query.type().scopeKey)).append(" = :scope");
            params.addValue("scope", query.scope());
        }
        return new Source(sql.toString(), params);
    }

    private record Source(String sql, MapSqlParameterSource params) {}
}
