package com.algolearner.platform.judge;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import jakarta.persistence.LockModeType;
import java.util.UUID;

public interface SubmissionRepository extends JpaRepository<SubmissionEntity, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from SubmissionEntity s where s.id = :id")
    Optional<SubmissionEntity> findByIdForUpdate(@Param("id") UUID id);

    List<SubmissionEntity> findByProblemIdOrderByCreatedAtAsc(UUID problemId);
}
