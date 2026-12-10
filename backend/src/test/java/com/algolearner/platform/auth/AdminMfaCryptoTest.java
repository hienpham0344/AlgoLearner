package com.algolearner.platform.auth;

import static org.assertj.core.api.Assertions.*;
import java.util.Base64;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class AdminMfaCryptoTest {
    private final String key = Base64.getEncoder().encodeToString(new byte[32]);
    @Test void ciphertextIsRandomizedAuthenticatedAndBoundToAccount() {
        var crypto = new AdminMfaCrypto(key);
        UUID owner = UUID.randomUUID();
        String a = crypto.encrypt(owner, "totp-seed");
        assertThat(a).doesNotContain("totp-seed");
        assertThat(crypto.encrypt(owner, "totp-seed")).isNotEqualTo(a);
        assertThat(crypto.decrypt(owner, a)).isEqualTo("totp-seed");
        assertThatThrownBy(() -> crypto.decrypt(UUID.randomUUID(), a)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> crypto.decrypt(owner, a.substring(0, a.length() - 3) + "AAA")).isInstanceOf(IllegalStateException.class);
    }
    @Test void rejectsMissingOrInvalidEncryptionKeys() {
        assertThatThrownBy(() -> new AdminMfaCrypto("")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new AdminMfaCrypto("invalid")).isInstanceOf(IllegalArgumentException.class);
    }
}
