package com.algolearner.platform.admin;

import com.algolearner.platform.audit.AuditService;
import com.algolearner.platform.common.exception.AppException;
import com.algolearner.platform.common.security.AccountAccess;
import java.sql.ResultSet;
import java.time.Clock;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class CodeLanguagePolicyServiceTest {
    @Test
    void rejectsUnsupportedAndUnavailableProvidersBeforeMutation() {
        var jdbc=mock(JdbcTemplate.class);var access=mock(AccountAccess.class);var audit=mock(AuditService.class);UUID admin=UUID.randomUUID();
        when(access.activeRole(admin)).thenReturn("ADMIN");
        var service=new CodeLanguagePolicyService(jdbc,access,audit,Clock.systemUTC(),"unavailable");
        assertThatThrownBy(()->service.update(admin,"CPP",true)).isInstanceOf(AppException.class);
        assertThatThrownBy(()->service.update(admin,"JAVA",true)).isInstanceOf(AppException.class);
        verifyNoInteractions(jdbc,audit);
    }
    @Test
    @SuppressWarnings("unchecked")
    void policyUpdateAuditsOnceAndDisabledPolicyBlocksNewExecution() {
        var jdbc=mock(JdbcTemplate.class);var access=mock(AccountAccess.class);var audit=mock(AuditService.class);UUID admin=UUID.randomUUID();
        when(access.activeRole(admin)).thenReturn("ADMIN");
        when(jdbc.query(anyString(),any(RowMapper.class),eq("JAVA"))).thenReturn(List.of(true),List.of(false));
        var service=new CodeLanguagePolicyService(jdbc,access,audit,Clock.systemUTC(),"docker");
        assertThat(service.update(admin,"JAVA",false)).isFalse();
        verify(audit).record(eq(admin),eq("ADMIN"),eq("CODE_LANGUAGE"),eq("JAVA"),eq("CODE_LANGUAGE_UPDATED"),eq("true"),eq("false"),anyString(),isNull());
        assertThatThrownBy(()->service.requireEnabled("JAVA")).isInstanceOfSatisfying(AppException.class,e->
                assertThat(e.getErrorCode()).isEqualTo("CODE_LANGUAGE_DISABLED"));
    }

    @Test
    void bulkConfigurationUsesExistingPolicyAndAuditsOnlyChanges() throws Exception {
        var jdbc = mock(JdbcTemplate.class);
        var access = mock(AccountAccess.class);
        var audit = mock(AuditService.class);
        UUID admin = UUID.randomUUID();
        when(access.activeRole(admin)).thenReturn("ADMIN");

        var java = mock(ResultSet.class);
        when(java.getString("language")).thenReturn("JAVA");
        when(java.getBoolean("enabled")).thenReturn(true);
        var python = mock(ResultSet.class);
        when(python.getString("language")).thenReturn("PYTHON");
        when(python.getBoolean("enabled")).thenReturn(true);
        when(jdbc.query(contains("FROM tbl_code_language_policy ORDER BY language FOR UPDATE"),
                org.mockito.ArgumentMatchers.<RowMapper<Object>>any())).thenAnswer(invocation -> {
            RowMapper<?> mapper = invocation.getArgument(1);
            return List.of(mapper.mapRow(java, 0), mapper.mapRow(python, 1));
        });
        when(jdbc.queryForList(contains("FROM tbl_code_language_policy WHERE enabled=TRUE"), eq(String.class)))
                .thenReturn(List.of("PYTHON"));

        var policy = new CodeLanguagePolicyService(jdbc, access, audit, Clock.systemUTC(), "docker");
        var administration = new JudgeLanguageAdministration(policy);
        assertThat(administration.replace(admin, Set.of("PYTHON"), " Maintenance ")).containsExactly("PYTHON");
        assertThat(administration.enabled()).containsExactly("PYTHON");

        verify(jdbc).update(contains("UPDATE tbl_code_language_policy"), eq(false), any(), eq("JAVA"));
        verify(jdbc, never()).update(contains("UPDATE tbl_code_language_policy"), any(), any(), eq("PYTHON"));
        verify(audit).record(admin, "ADMIN", "JUDGE_LANGUAGE_CONFIG", "GLOBAL", "JUDGE_LANGUAGES_CHANGED",
                "JAVA,PYTHON", "PYTHON", "Maintenance", null);
    }

}
