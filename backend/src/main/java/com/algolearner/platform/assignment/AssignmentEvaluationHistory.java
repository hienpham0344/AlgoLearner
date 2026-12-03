package com.algolearner.platform.assignment;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.sql.Timestamp;
import java.util.Collection;
import java.util.Map;
import java.util.HashMap;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Append-only grading generations. Mutable answer scores are the working projection only. */
@Service
@Profile("!mock")
@Transactional(readOnly = true)
public class AssignmentEvaluationHistory {
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final Clock clock;
    private final com.algolearner.platform.audit.AuditService audit;
    private final com.algolearner.platform.notification.NotificationPublisher notifications;
    public AssignmentEvaluationHistory(JdbcTemplate jdbc, ObjectMapper json, Clock clock, com.algolearner.platform.audit.AuditService audit,
            com.algolearner.platform.notification.NotificationPublisher notifications) {
        this.jdbc = jdbc; this.json = json; this.clock = clock; this.audit=audit; this.notifications=notifications;
    }
    record Part(UUID questionId, BigDecimal score, String feedback, UUID judgeJobId, Long judgeGeneration, String judgeVerdict, UUID judgeRevisionId) { }
    private record CodeResult(UUID job, Long generation, String verdict, UUID revision) { }
    public record Evaluation(UUID id, String kind, BigDecimal autoScore, BigDecimal manualScore,
            BigDecimal overriddenScore, BigDecimal finalScore, boolean complete, String reason, String parts,
            UUID actorId, Instant createdAt) {
        public Evaluation(UUID id, String kind, BigDecimal autoScore, BigDecimal manualScore,
                BigDecimal overriddenScore, BigDecimal finalScore, boolean complete, String reason, String parts) {
            this(id, kind, autoScore, manualScore, overriddenScore, finalScore, complete, reason, parts, null, null);
        }
    }
    @Transactional
    UUID append(AssignmentAttemptEntity attempt, List<AssignmentAnswerEntity> answers, UUID actor, String kind, String reason) {
        var id = UUID.randomUUID();
        var generation=jdbc.queryForObject("SELECT count(*)+1 FROM tbl_assignment_evaluation WHERE attempt_id=?",Long.class,attempt.getId());
        var codeResults=new java.util.HashMap<UUID,CodeResult>();
        jdbc.query("""
                SELECT DISTINCT ON(c.question_id) c.question_id,c.job_id,c.generation,j.status,c.revision_id FROM tbl_assignment_code_job c
                JOIN tbl_judge_job j ON j.id=c.job_id
                WHERE c.attempt_id=? AND c.applied_at IS NOT NULL ORDER BY c.question_id,c.generation DESC
                """,r->{codeResults.put(r.getObject(1,UUID.class),new CodeResult(r.getObject(2,UUID.class),r.getLong(3),r.getString(4),r.getObject(5,UUID.class)));},attempt.getId());
        var parts = answers.stream().map(a -> {
            var code=a.getScore()==null?null:codeResults.get(a.getQuestion().getId());
            return new Part(a.getQuestion().getId(), a.getScore(), a.getFeedback(), code==null?null:code.job(),
                    code==null?null:code.generation(),code==null?null:code.verdict(),code==null?null:code.revision());
        }).toList();
        final String encoded;
        try { encoded = json.writeValueAsString(parts); }
        catch (JsonProcessingException failure) { throw new IllegalStateException("Cannot serialize evaluation", failure); }
        jdbc.update("""
                INSERT INTO tbl_assignment_evaluation(id,attempt_id,actor_id,kind,generation,auto_score,manual_score,overridden_score,
                final_score,complete,reason,parts,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?)
                """, id, attempt.getId(), actor, kind, generation, attempt.getAutoScore(), attempt.getManualScore(),
                attempt.getOverriddenScore(), attempt.getFinalScore(), attempt.getStatus() == AttemptStatus.GRADED,
                reason, encoded, Timestamp.from(clock.instant()), Timestamp.from(clock.instant()));
        audit.record(actor,actorRole(actor),"ASSIGNMENT_ATTEMPT",attempt.getId().toString(),
                "EVALUATION_"+kind,String.valueOf(attempt.getCurrentEvaluationId()),
                "evaluation="+id+",complete="+(attempt.getStatus()==AttemptStatus.GRADED),reason,null);
        attempt.setCurrentEvaluationId(id);
        return id;
    }
    List<Evaluation> history(UUID attemptId) {
        return jdbc.query("""
                SELECT id,kind,auto_score,manual_score,overridden_score,final_score,complete,reason,parts::text,actor_id,created_at
                FROM tbl_assignment_evaluation WHERE attempt_id=? ORDER BY generation
                """, (r,n) -> new Evaluation(r.getObject(1, UUID.class), r.getString(2), r.getBigDecimal(3),
                r.getBigDecimal(4), r.getBigDecimal(5), r.getBigDecimal(6), r.getBoolean(7), r.getString(8), r.getString(9),
                r.getObject(10, UUID.class), r.getTimestamp(11) == null ? null : r.getTimestamp(11).toInstant()), attemptId);
    }
    Evaluation published(UUID attemptId, UUID evaluationId) {
        return history(attemptId).stream().filter(e -> e.id().equals(evaluationId)).findFirst().orElse(null);
    }
    public Map<UUID, Evaluation> publishedBatch(Collection<UUID> evaluationIds) {
        if (evaluationIds == null || evaluationIds.isEmpty()) return Map.of();
        return jdbc.query("""
                SELECT id, kind, auto_score, manual_score, overridden_score, final_score, complete, reason, parts::text
                FROM tbl_assignment_evaluation WHERE id = ANY(?)
                """, ps -> ps.setArray(1, ps.getConnection().createArrayOf("uuid", evaluationIds.toArray(UUID[]::new))),
                rs -> {
                    Map<UUID, Evaluation> result = new HashMap<>();
                    while (rs.next()) {
                        var evaluation = new Evaluation(rs.getObject(1, UUID.class), rs.getString(2), rs.getBigDecimal(3),
                                rs.getBigDecimal(4), rs.getBigDecimal(5), rs.getBigDecimal(6), rs.getBoolean(7), rs.getString(8), rs.getString(9));
                        result.put(evaluation.id(), evaluation);
                    }
                    return result;
                });
    }
    record SubmissionEvaluation(int count, UUID id, String kind, boolean complete, Instant createdAt) { }

    Map<UUID, SubmissionEvaluation> submissionSummaries(List<AssignmentAttemptEntity> attempts) {
        if (attempts.isEmpty()) return Map.of();
        var attemptIds = attempts.stream().map(AssignmentAttemptEntity::getId).toArray(UUID[]::new);
        var currentIds = attempts.stream().map(AssignmentAttemptEntity::getCurrentEvaluationId)
                .filter(Objects::nonNull).toArray(UUID[]::new);
        return jdbc.query("""
                SELECT totals.attempt_id, totals.evaluation_count, current_eval.id, current_eval.kind,
                       current_eval.complete, current_eval.created_at
                FROM (
                    SELECT attempt_id, count(*) AS evaluation_count
                    FROM tbl_assignment_evaluation
                    WHERE attempt_id = ANY(?)
                    GROUP BY attempt_id
                ) totals
                LEFT JOIN tbl_assignment_evaluation current_eval
                    ON current_eval.attempt_id = totals.attempt_id AND current_eval.id = ANY(?)
                """, ps -> {
                    ps.setArray(1, ps.getConnection().createArrayOf("uuid", attemptIds));
                    ps.setArray(2, ps.getConnection().createArrayOf("uuid", currentIds));
                }, rs -> {
                    Map<UUID, SubmissionEvaluation> result = new HashMap<>();
                    while (rs.next()) {
                        var createdAt = rs.getTimestamp("created_at");
                        result.put(rs.getObject("attempt_id", UUID.class), new SubmissionEvaluation(
                                rs.getInt("evaluation_count"), rs.getObject("id", UUID.class), rs.getString("kind"),
                                rs.getBoolean("complete"), createdAt == null ? null : createdAt.toInstant()));
                    }
                    return result;
                });
    }

    List<Part> parts(Evaluation evaluation) {
        try { return json.readValue(evaluation.parts(), json.getTypeFactory().constructCollectionType(List.class, Part.class)); }
        catch (JsonProcessingException failure) { throw new IllegalStateException("Cannot read evaluation parts", failure); }
    }
    private String actorRole(UUID actor) {
        return actor==null?"SYSTEM":jdbc.queryForObject("SELECT role FROM tbl_account WHERE id=?",String.class,actor);
    }
    /**
     * FR-NOT-002 AC-04 / FR-NOT-005: first publication -> GRADE_PUBLISHED; a later publication that changes the official
     * score or verdict -> ASSIGNMENT_REJUDGE when a rejudge produced it, GRADE_CHANGED otherwise. Unchanged results
     * are silent (FR-NOT-005 AC-03).
     */
    private void notifyOfficialResult(AssignmentAttemptEntity attempt, List<Evaluation> history, int previous, int current) {
        if (current < 0) return;
        var type = com.algolearner.platform.notification.NotificationType.GRADE_PUBLISHED;
        String title;
        var assignment = attempt.getAssignment();
        var score = history.get(current).finalScore();
        if (attempt.getPublishedEvaluationId() == null) {
            title = "Đã công bố điểm: " + assignment.getTitle();
        } else if (previous >= 0 && current > previous && officialResultChanged(history.get(previous), history.get(current))) {
            boolean rejudged = history.subList(previous + 1, current + 1).stream().anyMatch(value -> "REJUDGE".equals(value.kind()));
            type = rejudged ? com.algolearner.platform.notification.NotificationType.ASSIGNMENT_REJUDGE
                    : com.algolearner.platform.notification.NotificationType.GRADE_CHANGED;
            title = (rejudged ? "Kết quả chấm lại: " : "Điểm đã thay đổi: ") + assignment.getTitle();
        } else return;
        var classroomId = assignment.getClassroom().getId();
        notifications.publish(new com.algolearner.platform.notification.NotificationCommand(type,
                com.algolearner.platform.notification.NotificationTargetType.ASSIGNMENT, assignment.getId(), classroomId, title,
                score == null ? null : "Điểm chính thức: " + score.stripTrailingZeros().toPlainString(),
                "/classrooms/" + classroomId + "/assignments/" + assignment.getId(),
                com.algolearner.platform.notification.NotificationCommand.key(type, attempt.getId(), history.get(current).id())),
                attempt.getStudent().getId());
    }
    private boolean officialResultChanged(Evaluation previous,Evaluation current) {
        if(previous.finalScore()!=null && current.finalScore()!=null
                && previous.finalScore().compareTo(current.finalScore())!=0)return true;
        var oldVerdicts=new java.util.HashMap<UUID,String>();
        for(var part:parts(previous))if(part.judgeVerdict()!=null)oldVerdicts.put(part.questionId(),part.judgeVerdict());
        return parts(current).stream().anyMatch(part->part.judgeVerdict()!=null && oldVerdicts.containsKey(part.questionId())
                && !part.judgeVerdict().equals(oldVerdicts.get(part.questionId())));
    }
    @Transactional
    void publish(AssignmentAttemptEntity attempt) { publish(attempt,null); }
    @Transactional
    void publish(AssignmentAttemptEntity attempt,UUID actor) {
        if (attempt.getStatus() == AttemptStatus.GRADED && attempt.getCurrentEvaluationId() != null
                && !attempt.getCurrentEvaluationId().equals(attempt.getPublishedEvaluationId())) {
            audit.record(actor,actorRole(actor),"ASSIGNMENT_ATTEMPT",attempt.getId().toString(),
                    "PUBLISH_EVALUATION",String.valueOf(attempt.getPublishedEvaluationId()),attempt.getCurrentEvaluationId().toString(),null,null);
            var history=history(attempt.getId());
            int previous=-1,current=-1;
            for(int index=0;index<history.size();index++) {
                if(history.get(index).id().equals(attempt.getPublishedEvaluationId()))previous=index;
                if(history.get(index).id().equals(attempt.getCurrentEvaluationId()))current=index;
            }
            notifyOfficialResult(attempt, history, previous, current);
            attempt.setPublishedEvaluationId(attempt.getCurrentEvaluationId());
        }
    }
}
