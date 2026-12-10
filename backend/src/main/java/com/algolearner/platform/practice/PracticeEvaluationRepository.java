package com.algolearner.platform.practice;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import java.util.UUID;

public interface PracticeEvaluationRepository extends JpaRepository<PracticeEvaluationEntity, UUID> {
    Page<PracticeEvaluationEntity> findBySubmissionIdOrderBySequenceNumberDesc(UUID submissionId, Pageable pageable);
}
