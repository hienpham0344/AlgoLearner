package com.algolearner.platform.lesson;

import com.algolearner.platform.practice.LessonStatusPort;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.Set;
import java.util.UUID;

/**
 * Bridges Classroom Practice (4.8) to Lesson persistence (4.5) without exposing lesson entities.
 * Replaces the fallback {@code noLessonsArchived()} bean whenever JPA repositories are active.
 */
@Component
@Profile("!mock | (mock & integration)")
@Transactional(readOnly = true)
public class LessonStatusAdapter implements LessonStatusPort {

    private final LessonRepository lessonRepository;

    public LessonStatusAdapter(LessonRepository lessonRepository) {
        this.lessonRepository = lessonRepository;
    }

    @Override
    public boolean isArchived(UUID lessonId) {
        if (lessonId == null) {
            return false;
        }
        return lessonRepository.existsByIdAndStatus(lessonId, LessonStatus.ARCHIVED);
    }

    @Override
    public Set<UUID> archivedLessonIds(UUID classroomId) {
        if (classroomId == null) {
            return Set.of();
        }
        Set<UUID> ids = lessonRepository.findIdsByClassroomIdAndStatus(classroomId, LessonStatus.ARCHIVED);
        return ids == null || ids.isEmpty() ? Set.of() : Set.copyOf(ids);
    }
}
