package com.algolearner.platform.judge;

import com.algolearner.platform.auth.AccountEntity;
import com.algolearner.platform.auth.AccountRole;
import com.algolearner.platform.auth.AccountStatus;
import com.algolearner.platform.classroom.ClassroomMembershipRepository;
import com.algolearner.platform.classroom.ClassroomRepository;
import com.algolearner.platform.classroom.ClassroomStatus;
import com.algolearner.platform.classroom.MembershipStatus;
import com.algolearner.platform.common.exception.AppException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.context.annotation.Profile;
import static com.algolearner.platform.judge.JudgeTypes.JudgeContextType.PUBLIC_PROBLEM;

@Component @Profile("!mock")
public class JudgeAccessPolicy {
    private final ClassroomRepository classrooms;
    private final ClassroomMembershipRepository memberships;
    private final org.springframework.jdbc.core.JdbcTemplate jdbc;
    public JudgeAccessPolicy(ClassroomRepository classrooms, ClassroomMembershipRepository memberships, org.springframework.jdbc.core.JdbcTemplate jdbc) {
        this.jdbc=jdbc;this.classrooms=classrooms;this.memberships=memberships;
    }
    public void requireExecute(AccountEntity actor, JudgeProblemEntity problem) {
        if (!problem.isActive()) throw error(HttpStatus.UNPROCESSABLE_ENTITY,"PROBLEM_INACTIVE","Problem is not active");
        if (actor.getRole()==AccountRole.ADMIN) throw error(HttpStatus.FORBIDDEN,"ADMIN_CONTEXT_FORBIDDEN","Admin accounts cannot submit in learner contexts");
        requireRead(actor,problem);
        if(problem.getContextType()==JudgeTypes.JudgeContextType.CLASS_PRACTICE) {
            boolean directLessonAvailable=exists("SELECT (EXISTS(SELECT FROM tbl_classroom_practice p WHERE p.id=? AND p.classroom_id=? "
                    + "AND NOT EXISTS(SELECT FROM tbl_lesson l WHERE l.id=p.lesson_id AND l.status='ARCHIVED')) "
                    + "OR EXISTS(SELECT FROM tbl_class_practice p WHERE p.id=? AND p.classroom_id=?))",
                    problem.getContextId(),problem.getClassroomId(),problem.getContextId(),problem.getClassroomId());
            if(!directLessonAvailable || !com.algolearner.platform.lesson.LinkedLessonAccess.available(jdbc,
                    com.algolearner.platform.lesson.LinkedItemType.PRACTICE,problem.getContextId()))
                throw error(HttpStatus.UNPROCESSABLE_ENTITY,"PROBLEM_INACTIVE","Practice is unavailable through its lesson");
        }
        if(problem.getContextType()!=PUBLIC_PROBLEM) {
            var classroom=classrooms.findById(problem.getClassroomId()).orElseThrow(()->error(HttpStatus.NOT_FOUND,"CLASSROOM_NOT_FOUND","Classroom was not found"));
            if(classroom.getStatus()!=ClassroomStatus.ACTIVE || classroom.getOwner().getStatus()!=AccountStatus.ACTIVE)
                throw error(HttpStatus.UNPROCESSABLE_ENTITY,"CLASSROOM_UNAVAILABLE","Classroom is unavailable for execution");
            if(problem.getContextType()==JudgeTypes.JudgeContextType.CLASS_ASSIGNMENT && actor.getRole()==AccountRole.STUDENT)
                throw error(HttpStatus.FORBIDDEN,"ASSIGNMENT_EXECUTION_REQUIRES_ATTEMPT","Use the Assignment code execution endpoint with an authorized attempt");
        }
    }
    public void requireRead(AccountEntity actor,JudgeProblemEntity problem) {
        if(problem.getContextType()==PUBLIC_PROBLEM) {
            if(!exists("SELECT EXISTS(SELECT FROM tbl_public_problem WHERE id=? AND status='PUBLISHED')",problem.getContextId()))
                throw error(HttpStatus.UNPROCESSABLE_ENTITY,"PROBLEM_INACTIVE","Public problem is unavailable");
            return;
        }
        requireParent(problem,actor.getRole()==AccountRole.STUDENT);
        var classroom=classrooms.findById(problem.getClassroomId()).orElse(null);
        if(actor.getRole()==AccountRole.TEACHER && classroom!=null && classroom.getOwner().getId().equals(actor.getId()))return;
        if(actor.getRole()==AccountRole.STUDENT && memberships.findByClassroomIdAndStudentId(problem.getClassroomId(),actor.getId())
                .map(m->m.getStatus()==MembershipStatus.ACTIVE).orElse(false))return;
        throw error(HttpStatus.FORBIDDEN,"FORBIDDEN_OPERATION","Problem is outside the account's classroom scope");
    }
    /** History remains readable by the current owning teacher after the classroom is archived. */
    public void requireManageRead(AccountEntity actor,JudgeProblemEntity problem) {
        if(problem.getContextType()==PUBLIC_PROBLEM) {
            if(actor.getRole()==AccountRole.ADMIN)return;
            throw error(HttpStatus.FORBIDDEN,"FORBIDDEN_OPERATION","Only an admin may manage public Judge problems");
        }
        if(actor.getRole()==AccountRole.TEACHER && problem.getClassroomId()!=null && classrooms.findById(problem.getClassroomId())
                .map(c->c.getOwner().getId().equals(actor.getId())).orElse(false))return;
        throw error(HttpStatus.FORBIDDEN,"NOT_CLASS_OWNER","Teacher does not own this classroom");
    }
    public void requireManage(AccountEntity actor,JudgeProblemEntity problem) {
        requireManageRead(actor,problem);
        requireParent(problem,false);
        if(problem.getContextType()!=PUBLIC_PROBLEM && classrooms.findById(problem.getClassroomId())
                .map(c->c.getStatus()!=ClassroomStatus.ACTIVE || c.getOwner().getStatus()!=AccountStatus.ACTIVE).orElse(true))
            throw error(HttpStatus.UNPROCESSABLE_ENTITY,"CLASSROOM_UNAVAILABLE","Classroom is unavailable for changes");
    }
    private void requireParent(JudgeProblemEntity problem,boolean published) {
        if(problem.getContextType()==PUBLIC_PROBLEM) {
            if(!exists("SELECT EXISTS(SELECT FROM tbl_public_problem WHERE id=?)",problem.getContextId()))
                throw error(HttpStatus.NOT_FOUND,"JUDGE_CONTEXT_NOT_FOUND","Public problem context was not found");
            return;
        }
        String sql;
        if(problem.getContextType()==JudgeTypes.JudgeContextType.CLASS_PRACTICE) {
            sql="SELECT (EXISTS(SELECT FROM tbl_classroom_practice WHERE id=? AND classroom_id=?"+(published?" AND status='PUBLISHED'":"")+") OR EXISTS(SELECT FROM tbl_class_practice WHERE id=? AND classroom_id=?"+(published?" AND status='PUBLISHED'":"")+"))";
            if(exists(sql,problem.getContextId(),problem.getClassroomId(),problem.getContextId(),problem.getClassroomId()))return;
        } else {
            sql="SELECT EXISTS(SELECT FROM tbl_assignment_question q JOIN tbl_assignment a ON a.id=q.assignment_id WHERE q.id=? AND a.classroom_id=? AND q.question_type='CODE'"+(published?" AND a.status IN ('PUBLISHED','CLOSED')":"")+")";
            if(exists(sql,problem.getContextId(),problem.getClassroomId()))return;
        }
        throw error(HttpStatus.NOT_FOUND,"JUDGE_CONTEXT_NOT_FOUND","Judge context does not exist in this classroom");
    }
    private boolean exists(String sql,Object...args) { return Boolean.TRUE.equals(jdbc.queryForObject(sql,Boolean.class,args)); }
    private static AppException error(HttpStatus status,String code,String message){return new JudgeDomainException(status,code,message);}
    private static final class JudgeDomainException extends AppException {
        private JudgeDomainException(HttpStatus status,String code,String message){super(message,status,code);}
    }
}
