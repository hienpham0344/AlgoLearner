package com.algolearner.platform.practice;

import com.algolearner.platform.common.entity.BaseAuditableEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import java.time.Instant;
import java.util.UUID;

/** A completed evaluation is immutable; the submission is only the current official projection. */
@Entity @Table(name="tbl_practice_evaluation") @Getter @Setter @NoArgsConstructor
public class PracticeEvaluationEntity extends BaseAuditableEntity {
    @Id @Column(nullable=false,updatable=false) private UUID id;
    @ManyToOne(fetch=FetchType.LAZY) @JoinColumn(name="submission_id",nullable=false,updatable=false) private PracticeSubmissionEntity submission;
    @Column(name="sequence_no",nullable=false,updatable=false) private int sequenceNumber;
    @Column(name="testcase_version",nullable=false,updatable=false) private int testcaseVersion;
    @Column(name="testcase_snapshot",columnDefinition="TEXT",updatable=false) private String testcaseSnapshot;
    @Column(name="execution_config",columnDefinition="TEXT",updatable=false) private String executionConfig;
    @Column(name="trigger_type",nullable=false,updatable=false) private String triggerType;
    @Column(name="requested_by",updatable=false) private UUID requestedBy;
    @Column(nullable=false,updatable=false) private String status;
    @Enumerated(EnumType.STRING) @Column(updatable=false) private PracticeVerdict verdict;
    @Column(name="tests_passed",updatable=false) private Integer testsPassed;
    @Column(name="total_tests",updatable=false) private Integer totalTests;
    @Column(name="runtime_ms",updatable=false) private Integer runtimeMs;
    @Column(name="memory_kb",updatable=false) private Integer memoryKb;
    @Column(name="judge_details",columnDefinition="TEXT",updatable=false) private String judgeDetails;
    @Column(name="requested_at",updatable=false) private Instant requestedAt;
    @Column(name="evaluated_at",nullable=false,updatable=false) private Instant evaluatedAt;
}
