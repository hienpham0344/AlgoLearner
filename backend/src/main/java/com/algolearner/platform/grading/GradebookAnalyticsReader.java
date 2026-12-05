package com.algolearner.platform.grading;

import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;
import org.springframework.security.core.Authentication;

/** Current Gradebook percentages for active classroom members with a defined grade. */
public interface GradebookAnalyticsReader {
    Map<UUID, BigDecimal> currentPercentages(Authentication principal, UUID classroomId);
}
