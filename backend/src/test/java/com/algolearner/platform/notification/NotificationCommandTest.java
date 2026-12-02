package com.algolearner.platform.notification;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class NotificationCommandTest {
    private static final UUID TARGET = UUID.randomUUID();

    @Test
    void keyIsStablePerBusinessEvent() {
        assertThat(NotificationCommand.key(NotificationType.ASSIGNMENT_DEADLINE, TARGET))
                .isEqualTo("ASSIGNMENT_DEADLINE:" + TARGET);
    }

    @Test
    void longTitleAndMessageAreTruncated() {
        var command = new NotificationCommand(NotificationType.ANNOUNCEMENT, NotificationTargetType.ANNOUNCEMENT, TARGET,
                null, "t".repeat(400), "m".repeat(2000), "/classrooms", "k");
        assertThat(command.title()).hasSize(255);
        assertThat(command.message()).hasSize(1000);
    }

    @Test
    void systemNotificationHasNoTargetAndOthersRequireOne() {
        assertThatThrownBy(() -> new NotificationCommand(NotificationType.SYSTEM, NotificationTargetType.SYSTEM, TARGET,
                null, "t", null, null, "k")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new NotificationCommand(NotificationType.ANNOUNCEMENT, NotificationTargetType.ANNOUNCEMENT, null,
                null, "t", null, null, "k")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void dedupKeyAndTitleAreRequired() {
        assertThatThrownBy(() -> new NotificationCommand(NotificationType.SYSTEM, NotificationTargetType.SYSTEM, null,
                null, "t", null, null, " ")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new NotificationCommand(NotificationType.SYSTEM, NotificationTargetType.SYSTEM, null,
                null, " ", null, null, "k")).isInstanceOf(IllegalArgumentException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"https://evil.example", "//evil.example/x", "/\\evil.example", "javascript:alert(1)", "/a b", "relative"})
    void unsafeRoutesAreRejected(String route) {
        assertThat(NotificationCommand.isSafeRoute(route)).isFalse();
        assertThatThrownBy(() -> new NotificationCommand(NotificationType.SYSTEM, NotificationTargetType.SYSTEM, null,
                null, "t", null, route, "k")).isInstanceOf(IllegalArgumentException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"/notifications", "/classrooms/1f0e/assignments/2a?tab=grade", "/teacher/courses/abc-def"})
    void applicationRoutesAreAccepted(String route) {
        assertThat(NotificationCommand.isSafeRoute(route)).isTrue();
    }
}
