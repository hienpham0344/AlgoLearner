package com.algolearner.platform.lesson;

import com.algolearner.platform.practice.LessonStatusPort;
import com.algolearner.platform.practice.PracticeJudgeConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class LessonStatusAdapterTest {

    private final LessonRepository lessonRepository = mock(LessonRepository.class);
    private final LessonStatusAdapter adapter = new LessonStatusAdapter(lessonRepository);

    @Test
    void isArchivedDelegatesToRepositoryAndHandlesNull() {
        assertThat(adapter.isArchived(null)).isFalse();
        verifyNoInteractions(lessonRepository);

        UUID archivedId = UUID.randomUUID();
        UUID publishedId = UUID.randomUUID();
        when(lessonRepository.existsByIdAndStatus(archivedId, LessonStatus.ARCHIVED)).thenReturn(true);
        when(lessonRepository.existsByIdAndStatus(publishedId, LessonStatus.ARCHIVED)).thenReturn(false);

        assertThat(adapter.isArchived(archivedId)).isTrue();
        assertThat(adapter.isArchived(publishedId)).isFalse();
        verify(lessonRepository).existsByIdAndStatus(archivedId, LessonStatus.ARCHIVED);
        verify(lessonRepository).existsByIdAndStatus(publishedId, LessonStatus.ARCHIVED);
    }

    @Test
    void archivedLessonIdsReturnsImmutableSetAndHandlesNull() {
        assertThat(adapter.archivedLessonIds(null)).isEmpty();
        verifyNoInteractions(lessonRepository);

        UUID classroomId = UUID.randomUUID();
        UUID lesson1 = UUID.randomUUID();
        UUID lesson2 = UUID.randomUUID();
        when(lessonRepository.findIdsByClassroomIdAndStatus(classroomId, LessonStatus.ARCHIVED))
                .thenReturn(Set.of(lesson1, lesson2));

        Set<UUID> result = adapter.archivedLessonIds(classroomId);
        assertThat(result).containsExactlyInAnyOrder(lesson1, lesson2);

        UUID emptyClass = UUID.randomUUID();
        when(lessonRepository.findIdsByClassroomIdAndStatus(emptyClass, LessonStatus.ARCHIVED)).thenReturn(null);
        assertThat(adapter.archivedLessonIds(emptyClass)).isEmpty();
    }

    @Test
    void springContextOverridesNoLessonsArchivedFallback() {
        new ApplicationContextRunner()
                .withBean(LessonRepository.class, () -> mock(LessonRepository.class))
                .withUserConfiguration(LessonStatusAdapter.class, PracticeJudgeConfiguration.class)
                .run(ctx -> {
                    assertThat(ctx).hasSingleBean(LessonStatusPort.class);
                    assertThat(ctx.getBean(LessonStatusPort.class)).isInstanceOf(LessonStatusAdapter.class);
                });
    }

    @Test
    void mockProfileKeepsFallbackWithoutLessonRepository() {
        new ApplicationContextRunner()
                .withPropertyValues("spring.profiles.active=mock")
                .withUserConfiguration(LessonStatusAdapter.class, PracticeJudgeConfiguration.class)
                .run(ctx -> {
                    assertThat(ctx).hasSingleBean(LessonStatusPort.class);
                    assertThat(ctx.getBean(LessonStatusPort.class)).isNotInstanceOf(LessonStatusAdapter.class);
                    assertThat(ctx.getBean(LessonStatusPort.class).isArchived(UUID.randomUUID())).isFalse();
                });
    }
}
