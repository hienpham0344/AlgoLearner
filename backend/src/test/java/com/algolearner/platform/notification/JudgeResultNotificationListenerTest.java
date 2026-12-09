package com.algolearner.platform.notification;

import com.algolearner.platform.judge.SubmissionResultChangedEvent;
import com.algolearner.platform.judge.JudgeTypes.JudgeContextType;
import com.algolearner.platform.judge.JudgeTypes.JudgeStatus;
import com.algolearner.platform.practice.PracticeSubmissionResultChangedEvent;
import com.algolearner.platform.practice.PracticeVerdict;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class JudgeResultNotificationListenerTest {
    @Test
    void changedOfficialResultUsesStableEvaluationDedupAndNoHiddenPayload() {
        var publisher=mock(NotificationPublisher.class);var listener=new JudgeResultNotificationListener(publisher);
        UUID evaluation=UUID.randomUUID(),student=UUID.randomUUID(),classroom=UUID.randomUUID();
        var event=new SubmissionResultChangedEvent(UUID.randomUUID(),student,JudgeStatus.ACCEPTED,JudgeStatus.WRONG_ANSWER,
                evaluation,UUID.randomUUID(),JudgeContextType.CLASS_PRACTICE,classroom);
        listener.changed(event);
        var capture=ArgumentCaptor.forClass(NotificationCommand.class);verify(publisher).publish(capture.capture(),eq(student));
        assertThat(capture.getValue().dedupKey()).isEqualTo("JUDGE_RESULT_CHANGED:"+evaluation);
        assertThat(capture.getValue().targetType()).isEqualTo(NotificationTargetType.CLASSROOM);
        assertThat(capture.getValue().targetId()).isEqualTo(classroom);
        assertThat(capture.getValue().message()).doesNotContain("WRONG_ANSWER","ACCEPTED");
    }
    @Test
    void unchangedOrInfrastructureResultsDoNotSendNotification() {
        var publisher=mock(NotificationPublisher.class);var listener=new JudgeResultNotificationListener(publisher);
        UUID id=UUID.randomUUID();
        listener.changed(new SubmissionResultChangedEvent(id,id,JudgeStatus.ACCEPTED,JudgeStatus.ACCEPTED,id,id,JudgeContextType.PUBLIC_PROBLEM,null));
        listener.changed(new SubmissionResultChangedEvent(id,id,JudgeStatus.ACCEPTED,JudgeStatus.JUDGE_ERROR,id,id,JudgeContextType.PUBLIC_PROBLEM,null));
        listener.changed(new PracticeSubmissionResultChangedEvent(id,id,id,id,id,PracticeVerdict.ACCEPTED,PracticeVerdict.ACCEPTED,2,2));
        verifyNoInteractions(publisher);
    }
    @Test
    void partialResultChangeNotifiesEvenWithSameVerdict() {
        var publisher=mock(NotificationPublisher.class);var listener=new JudgeResultNotificationListener(publisher);UUID id=UUID.randomUUID();
        listener.changed(new PracticeSubmissionResultChangedEvent(id,id,id,id,id,PracticeVerdict.WRONG_ANSWER,PracticeVerdict.WRONG_ANSWER,1,2));
        verify(publisher).publish(any(NotificationCommand.class),eq(id));
    }
}
