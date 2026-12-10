package com.algolearner.platform.course;

import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@Profile("!mock & !test")
public class CourseImageCleanupScheduler {
    private final CourseImageService images;

    public CourseImageCleanupScheduler(CourseImageService images) {
        this.images = images;
    }

    @Scheduled(fixedDelayString = "${app.course.images.cleanup-poll-ms:60000}")
    public void cleanAbandonedUploads() {
        images.cleanupAbandoned();
    }
}
