package com.algolearner.platform.notification;

import com.algolearner.platform.practice.PracticeSubmissionResultChangedEvent;
import com.algolearner.platform.judge.SubmissionResultChangedEvent;
import com.algolearner.platform.judge.JudgeTypes.JudgeContextType;
import com.algolearner.platform.judge.JudgeTypes.JudgeStatus;
import java.util.Set;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Result changes are delivered in the same official-result transaction; retries deduplicate by evaluation id. */
@Component
@Profile("!mock")
@Transactional(propagation=Propagation.MANDATORY)
public class JudgeResultNotificationListener {
    private final NotificationPublisher notifications;
    public JudgeResultNotificationListener(NotificationPublisher notifications) { this.notifications=notifications; }

    @EventListener
    public void changed(SubmissionResultChangedEvent event) {
        if(event.evaluationId()==null || event.contextId()==null || event.contextType()==null
                || event.previousStatus()==event.newStatus()
                || Set.of(JudgeStatus.JUDGE_ERROR,JudgeStatus.CANCELLED,JudgeStatus.PENDING,JudgeStatus.QUEUED,JudgeStatus.JUDGING).contains(event.newStatus()))return;
        boolean publicProblem=event.contextType()==JudgeContextType.PUBLIC_PROBLEM;
        if(!publicProblem && event.classroomId()==null)return;
        var target=publicProblem?NotificationTargetType.PUBLIC_PROBLEM:NotificationTargetType.CLASSROOM;
        var targetId=publicProblem?event.contextId():event.classroomId();
        String link=publicProblem?"/practice/problems/"+event.contextId():"/classrooms/"+event.classroomId();
        notifications.publish(new NotificationCommand(NotificationType.GRADE_CHANGED,target,targetId,event.classroomId(),
                "Submission result updated","Your submission was evaluated again. Open the activity to see the current result.",
                link,"JUDGE_RESULT_CHANGED:"+event.evaluationId()),event.submitterId());
    }

    @EventListener
    public void changed(PracticeSubmissionResultChangedEvent event) {
        if(event.evaluationId()==null || event.classroomId()==null
                || event.newVerdict()==com.algolearner.platform.practice.PracticeVerdict.INTERNAL_ERROR
                || event.previousVerdict()==event.newVerdict() && event.previousPassed()==event.newPassed())return;
        notifications.publish(new NotificationCommand(NotificationType.GRADE_CHANGED,NotificationTargetType.CLASSROOM,
                event.classroomId(),event.classroomId(),"Practice result updated",
                "Your practice submission was evaluated again. Open the classroom to see the current result.",
                "/classrooms/"+event.classroomId(),"PRACTICE_RESULT_CHANGED:"+event.evaluationId()),event.studentId());
    }
}
