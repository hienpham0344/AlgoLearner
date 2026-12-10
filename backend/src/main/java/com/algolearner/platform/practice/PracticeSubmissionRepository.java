package com.algolearner.platform.practice;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.Optional;
import java.util.UUID;

public interface PracticeSubmissionRepository extends JpaRepository<PracticeSubmissionEntity, UUID> {
    @EntityGraph(attributePaths = "student")
    Page<PracticeSubmissionEntity> findByPracticeIdAndStudentId(UUID practiceId, UUID studentId, Pageable pageable);
    @EntityGraph(attributePaths = "student")
    Page<PracticeSubmissionEntity> findByPracticeId(UUID practiceId, Pageable pageable);
    @EntityGraph(attributePaths = "student")
    Optional<PracticeSubmissionEntity> findByIdAndPracticeId(UUID id, UUID practiceId);
    boolean existsByPracticeIdAndTestcaseVersion(UUID practiceId, int testcaseVersion);

    /** Flags submissions judged against an older testcase version. Verdicts and completions are left untouched. */
    @Modifying(flushAutomatically = true)
    @Query("UPDATE PracticeSubmissionEntity s SET s.rejudgeStatus = :status WHERE s.practice.id = :practiceId AND s.testcaseVersion < :version")
    int markForRejudge(@Param("practiceId") UUID practiceId, @Param("version") int version, @Param("status") RejudgeStatus status);

    interface ExpiredRejudge {
        UUID getId(); UUID getPracticeId(); UUID getClassroomId();
    }
    @Query("SELECT s.id AS id,s.practice.id AS practiceId,s.practice.classroom.id AS classroomId FROM PracticeSubmissionEntity s "
            + "WHERE s.rejudgeToken IS NOT NULL AND s.rejudgeLeaseUntil <= :now ORDER BY s.rejudgeLeaseUntil,s.id")
    java.util.List<ExpiredRejudge> findExpiredRejudges(@Param("now") java.time.Instant now, Pageable pageable);
}
