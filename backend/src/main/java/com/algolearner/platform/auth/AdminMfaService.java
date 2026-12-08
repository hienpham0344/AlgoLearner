package com.algolearner.platform.auth;

import static com.algolearner.platform.auth.AdminMfaDtos.*;
import com.algolearner.platform.audit.AuditService;
import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("internal-auth")
@Transactional(readOnly=true)
public class AdminMfaService {
    private final AuthService auth;
    private final AccountRepository accounts;
    private final AdminMfaRepository repository;
    private final AdminMfaPolicy policy;
    private final AuthSessionService sessions;
    private final org.springframework.security.crypto.password.PasswordEncoder passwords;
    private final AuditService audit;
    private final Clock clock;
    public AdminMfaService(AuthService auth,AccountRepository accounts,AdminMfaRepository repository,
            AdminMfaPolicy policy,AuthSessionService sessions,org.springframework.security.crypto.password.PasswordEncoder passwords,
            AuditService audit,Clock clock) {
        this.auth=auth;this.accounts=accounts;this.repository=repository;this.policy=policy;
        this.sessions=sessions;this.passwords=passwords;this.audit=audit;this.clock=clock;
    }

    @Transactional(noRollbackFor={ApiException.class,AdminMfaException.class})
    public ChallengeView challenge(AuthDtos.LoginRequest input,String userAgent) {
        policy.crypto();
        UUID id=auth.verifyAdminCredentials(input);
        var account=activeAdmin(id);
        var factor=repository.factor(id);
        requireUnlocked(factor);
        if(factor.lockedUntil()!=null) repository.clearFailures(id,clock.instant());
        return create(account,factor,factor.encryptedSeed()==null?"ENROLL":"LOGIN",input.rememberMe(),userAgent);
    }

    @Transactional(noRollbackFor=AdminMfaException.class)
    public EnrollmentView enrollment(String token) {
        var context=context(token);
        if(!context.challenge().purpose().equals("ENROLL") && !context.challenge().purpose().equals("CHANGE"))
            throw AdminMfaException.invalid();
        String secret=policy.crypto().decrypt(context.account().getId(),context.challenge().pendingSeed());
        String label=URLEncoder.encode("AlgoLearner:"+context.account().getUsername(),StandardCharsets.UTF_8).replace("+","%20");
        return new EnrollmentView(secret,"otpauth://totp/"+label+"?secret="+secret+"&issuer=AlgoLearner&algorithm=SHA1&digits=6&period=30",
                context.challenge().expiresAt());
    }

    @Transactional(noRollbackFor=AdminMfaException.class)
    public VerifiedView verify(Verification input) {
        var context=context(input.challengeToken());
        var challenge=context.challenge();var factor=context.factor();UUID id=context.account().getId();
        Instant now=clock.instant();
        List<String> recovery=List.of();
        if(challenge.purpose().equals("LOGIN")) {
            if(!proof(context.account(),factor,input.code())) {
                repository.failure(challenge,factor,now);failed(id);throw AdminMfaException.invalid();
            }
        } else {
            String seed=policy.crypto().decrypt(id,challenge.pendingSeed());
            long step=TotpCodes.acceptedStep(seed,input.code(),now,-1);
            if(step<0) {repository.failure(challenge,factor,now);failed(id);throw AdminMfaException.invalid();}
            repository.replaceFactor(id,challenge.pendingSeed(),step,now);
            repository.revokeRecovery(id,now);
            var issued=new ArrayList<String>();
            for(int i=0;i<10;i++) {
                String code=SecretTokens.create();issued.add(code);repository.recovery(id,SecretTokens.hash(code),now);
            }
            recovery=List.copyOf(issued);
            sessions.revokeOtherSessions(id,null);
            audit.record(id,"ADMIN","ACCOUNT",id.toString(),challenge.purpose().equals("CHANGE")?"ADMIN_MFA_CHANGED":"ADMIN_MFA_ENROLLED",
                    null,"MFA_ENABLED",null,null);
        }
        repository.consume(challenge.id(),now);
        repository.invalidateChallenges(id,now);
        audit.record(id,"ADMIN","ACCOUNT",id.toString(),"ADMIN_MFA_LOGIN",null,"VERIFIED",null,null);
        return new VerifiedView(sessions.issueMfa(context.account(),challenge.rememberMe(),challenge.userAgent()),recovery);
    }

    @Transactional(noRollbackFor=AdminMfaException.class)
    public ChallengeView change(UUID id,ChangeFactor input,String userAgent) {
        policy.crypto();
        var account=activeAdmin(id);var factor=repository.factor(id);requireUnlocked(factor);
        if(factor.encryptedSeed()==null || !passwords.matches(input.currentPassword(),account.getPasswordHash())
                || !proof(account,factor,input.code())) {
            repository.factorFailure(factor,clock.instant());failed(id);throw AdminMfaException.invalid();
        }
        return create(account,factor,"CHANGE",false,userAgent);
    }

    private ChallengeView create(AccountEntity account,AdminMfaRepository.Factor factor,String purpose,
            boolean rememberMe,String userAgent) {
        UUID id=account.getId();Instant now=clock.instant();String raw=SecretTokens.create();
        repository.invalidateChallenges(id,now);
        String pending=purpose.equals("LOGIN")?null:policy.crypto().encrypt(id,TotpCodes.newSecret());
        var challenge=new AdminMfaRepository.Challenge(UUID.randomUUID(),id,purpose,factor.generation(),pending,
                rememberMe,userAgent==null?null:userAgent.substring(0,Math.min(255,userAgent.length())),now.plusSeconds(300),0,null);
        repository.create(challenge,SecretTokens.hash(raw),now);
        return new ChallengeView(raw,challenge.expiresAt(),!purpose.equals("LOGIN"));
    }
    private boolean proof(AccountEntity account,AdminMfaRepository.Factor factor,String code) {
        UUID id=account.getId();Instant now=clock.instant();
        if(code!=null && code.matches("[A-Za-z0-9_-]{43}")) {
            if(repository.consumeRecovery(id,SecretTokens.hash(code),now)) {
                repository.clearFailures(id,now);
                audit.record(id,"ADMIN","ACCOUNT",id.toString(),"ADMIN_MFA_RECOVERY_USED",null,"CONSUMED",null,null);
                return true;
            }
            return false;
        }
        String seed=policy.crypto().decrypt(id,factor.encryptedSeed());
        long step=TotpCodes.acceptedStep(seed,code,now,factor.lastStep());
        if(step<0) return false;
        repository.acceptStep(id,step,now);return true;
    }
    private record Context(AccountEntity account,AdminMfaRepository.Factor factor,AdminMfaRepository.Challenge challenge) { }
    private Context context(String token) {
        if(token==null || !token.matches("[A-Za-z0-9_-]{43}")) throw AdminMfaException.invalid();
        String hash=SecretTokens.hash(token);
        UUID id=repository.challengeAccount(hash).orElseThrow(AdminMfaException::invalid);
        var account=activeAdmin(id);var factor=repository.factor(id);requireUnlocked(factor);
        var challenge=repository.challenge(hash).orElseThrow(AdminMfaException::invalid);
        if(challenge.consumedAt()!=null || !challenge.expiresAt().isAfter(clock.instant()) || challenge.failures()>=5
                || challenge.generation()!=factor.generation()) throw AdminMfaException.invalid();
        return new Context(account,factor,challenge);
    }
    private AccountEntity activeAdmin(UUID id) {
        return accounts.findForUpdateById(id).filter(a->a.getRole()==AccountRole.ADMIN && a.getStatus()==AccountStatus.ACTIVE)
                .orElseThrow(()->new ApiException(ErrorCode.UNAUTHORIZED_ACCESS));
    }
    private void requireUnlocked(AdminMfaRepository.Factor factor) {
        if(factor.lockedUntil()!=null && factor.lockedUntil().isAfter(clock.instant())) throw AdminMfaException.invalid();
    }
    private void failed(UUID id) {
        audit.record(id, "ADMIN", "ACCOUNT", id.toString(), "ADMIN_MFA_FAILED", "FAILURE",
                null, "VERIFICATION_FAILED", null, null, AuditService.RequestContext.EMPTY);
    }
}
