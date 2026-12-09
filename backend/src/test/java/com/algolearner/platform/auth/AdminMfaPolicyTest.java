package com.algolearner.platform.auth;

import static org.assertj.core.api.Assertions.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class AdminMfaPolicyTest {
    private final String key="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
    @Test void productionCannotDisableMfaAndRequiresDedicatedKey() {
        var env=new MockEnvironment();env.setActiveProfiles("internal-auth","production");
        assertThat(new AdminMfaPolicy(env,false,key).requires(AccountRole.ADMIN)).isTrue();
        assertThatThrownBy(()->new AdminMfaPolicy(env,false,"")).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void developmentRetainsLoginAndCanExplicitlyEnableMfa() {
        var env=new MockEnvironment();env.setActiveProfiles("dev");
        assertThat(new AdminMfaPolicy(env,false,"").requires(AccountRole.ADMIN)).isFalse();
        var policy=new AdminMfaPolicy(env,true,key);
        assertThat(policy.requires(AccountRole.ADMIN)).isTrue();
        assertThat(policy.requires(AccountRole.STUDENT)).isFalse();
        assertThat(policy.requires(AccountRole.TEACHER)).isFalse();
    }
}
