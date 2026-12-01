package com.algolearner.platform.notification;

/** SRS 4.13 event catalogue. Streak reminders (FR-NOT-003) are deferred for the MVP and intentionally absent. */
public enum NotificationType {
    CLASS_INVITATION,
    CLASS_JOIN_APPROVED,
    ANNOUNCEMENT,
    ASSIGNMENT_PUBLISHED,
    ASSIGNMENT_DEADLINE,
    ASSIGNMENT_LOCKED,
    ASSIGNMENT_REOPENED,
    ASSIGNMENT_REJUDGE,
    GRADE_PUBLISHED,
    GRADE_CHANGED,
    PUBLIC_COURSE_REVIEW,
    PUBLIC_PROBLEM_REVIEW,
    SYSTEM
}
