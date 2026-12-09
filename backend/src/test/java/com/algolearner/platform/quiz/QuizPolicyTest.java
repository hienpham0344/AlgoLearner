package com.algolearner.platform.quiz;

import org.junit.jupiter.api.Test;
import java.time.Instant;
import static org.assertj.core.api.Assertions.*;

class QuizPolicyTest {
    @Test
    void cutoffIsExclusiveAtServerMicrosecondBoundary() {
        var cutoff=Instant.parse("2026-11-18T00:00:00.123456Z");
        assertThat(QuizPolicy.expired(cutoff.minusNanos(1000),cutoff)).isFalse();
        assertThat(QuizPolicy.expired(cutoff,cutoff)).isTrue();
        assertThat(QuizPolicy.expired(cutoff.plusNanos(1000),cutoff)).isTrue();
    }
    @Test
    void frozenCutoffUsesDurationAndIsAbsentWithoutTimer() {
        var start=Instant.parse("2026-11-18T00:00:00Z");
        assertThat(QuizPolicy.cutoff(start,60)).isEqualTo(start.plusSeconds(60));
        assertThat(QuizPolicy.cutoff(start,null)).isNull();
    }

    @Test
    void rejectsDuplicateTrimmedOptionTextsWithinSameQuestion() {
        var qId = java.util.UUID.randomUUID();
        var duplicateQuestion = new QuizDtos.Question(
                qId,
                "Pick one",
                QuizDtos.QuestionType.SINGLE_CHOICE,
                QuizDtos.Scoring.ALL_OR_NOTHING,
                java.math.BigDecimal.TEN,
                java.util.List.of(
                        new QuizDtos.Option(java.util.UUID.randomUUID(), "Option A", true),
                        new QuizDtos.Option(java.util.UUID.randomUUID(), "  Option A  ", false)));
        var config = new QuizDtos.Configure(
                "Quiz title", true, null, null, 300, 1, false, false, false,
                QuizDtos.ReleasePolicy.IMMEDIATE, QuizDtos.TimeoutMode.AUTO_SUBMIT,
                java.util.List.of(duplicateQuestion));
        assertThatThrownBy(() -> QuizPolicy.validate(config))
                .isInstanceOfSatisfying(com.algolearner.platform.common.exception.ApiException.class,
                        ex -> assertThat(ex.getErrorCode()).isEqualTo(
                                com.algolearner.platform.common.exception.ErrorCode.VALIDATION_FAILED.getCode()));
    }
}
