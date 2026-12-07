package com.algolearner.platform.report;

import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.grading.GradebookAccess;
import com.algolearner.platform.grading.GradebookAnalyticsReader;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.Authentication;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class TeacherClassAnalyticsServiceTest {
    private final GradebookAccess access = mock(GradebookAccess.class);
    private final GradebookAnalyticsReader gradebook = mock(GradebookAnalyticsReader.class);
    private final AdminReportRepository roster = mock(AdminReportRepository.class);
    private final TeacherAnalyticsRepository repository = mock(TeacherAnalyticsRepository.class);
    private final TeacherClassAnalyticsService service = new TeacherClassAnalyticsService(access, gradebook, roster, repository);
    private final Authentication teacher = mock(Authentication.class);
    private final UUID classroom = UUID.randomUUID();

    @Test
    void convertsLocalDatesToHalfOpenUtcRangeAndValidatesBounds() {
        var filter = AnalyticsFilter.parse("2026-12-04", "2026-12-05");
        assertThat(filter.fromInclusive()).isEqualTo(Instant.parse("2026-12-03T17:00:00Z"));
        assertThat(filter.toExclusive()).isEqualTo(Instant.parse("2026-12-04T17:00:00Z"));
        assertThat(AnalyticsFilter.parse(null, "2026-12-05").fromInclusive()).isNull();
        assertThat(AnalyticsFilter.parse("2026-12-04", null).toExclusive()).isNull();
        assertThatThrownBy(() -> AnalyticsFilter.parse("2026-12-04", "2026-12-04")).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> AnalyticsFilter.parse("2026-12-05", "2026-12-04")).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> AnalyticsFilter.parse("2026-02-30", null)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> AnalyticsFilter.parse("", null)).isInstanceOf(ApiException.class);
    }

    @Test
    void emptyClassHasZeroCountsAndNullRates() {
        var view = service.analytics(teacher, classroom, null, null);
        assertThat(view.students()).isEmpty();
        assertThat(view.activeStudentCount()).isZero();
        assertThat(view.trackableItemCount()).isZero();
        assertThat(view.metrics()).isEqualTo(new TeacherAnalyticsDtos.Metrics(0, null, 0, 0, null, null));
        var order = inOrder(access, roster, repository);
        order.verify(access).requireTeacherRead(teacher, classroom);
        order.verify(roster).findActiveStudents(classroom);
        order.verify(repository).countItems(classroom);
        verifyNoInteractions(gradebook);
    }

    @Test
    void deniedOwnerCheckStopsAllAnalyticsReads() {
        doThrow(new ApiException(com.algolearner.platform.common.exception.ErrorCode.FORBIDDEN_OPERATION))
                .when(access).requireTeacherRead(teacher, classroom);
        assertThatThrownBy(() -> service.analytics(teacher, classroom, null, null)).isInstanceOf(ApiException.class);
        verifyNoInteractions(roster, repository, gradebook);
    }

    @Test
    void zeroGradeIsIncludedInAverageAndUngradedStudentRemainsNull() {
        var zero = UUID.randomUUID();
        var ungraded = UUID.randomUUID();
        var passing = UUID.randomUUID();
        when(roster.findActiveStudents(classroom)).thenReturn(List.of(
                new AdminReportRepository.StudentSummary(zero, "a", "A"),
                new AdminReportRepository.StudentSummary(ungraded, "b", "B"),
                new AdminReportRepository.StudentSummary(passing, "c", "C")));
        when(gradebook.currentPercentages(teacher, classroom)).thenReturn(Map.of(
                zero, BigDecimal.ZERO, passing, new BigDecimal("80")));

        var view = service.analytics(teacher, classroom, null, null);
        assertThat(view.metrics().currentGradePercentage()).isEqualByComparingTo("40");
        assertThat(view.students().get(0).metrics().currentGradePercentage()).isZero();
        assertThat(view.students().get(1).metrics().currentGradePercentage()).isNull();
    }
}
