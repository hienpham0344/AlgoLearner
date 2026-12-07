package com.algolearner.platform.admin;

import com.algolearner.platform.common.exception.ApiException;
import com.algolearner.platform.common.exception.ErrorCode;
import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.time.Clock;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** Deployment-provisioned RFC 6238 TOTP for the single fixed administrator. */
@Component
@Profile("internal-auth")
public class AdminMfa {
    private final byte[] secret;
    private final boolean production;
    private final Clock clock;

    public AdminMfa(@Value("${app.security.admin-mfa.secret:}") String configuredSecret,
            Environment environment, Clock clock) {
        this.secret = decode(configuredSecret);
        this.production = java.util.Arrays.stream(environment.getActiveProfiles())
                .anyMatch(profile -> profile.equals("prod") || profile.equals("production"));
        this.clock = clock;
        if (production && secret.length < 20)
            throw new IllegalStateException("Production administrator MFA secret must contain at least 160 bits.");
    }

    public void verify(String code) {
        if (secret.length == 0 && !production) return;
        if (code == null || !code.matches("[0-9]{6}")) throw invalid();
        long step = clock.instant().getEpochSecond() / 30;
        int supplied = Integer.parseInt(code);
        int match = 0;
        for (long offset = -1; offset <= 1; offset++) match |= (totp(step + offset) == supplied ? 1 : 0);
        if (match == 0) throw invalid();
    }

    private int totp(long counter) {
        try {
            Mac mac = Mac.getInstance("HmacSHA1");
            mac.init(new SecretKeySpec(secret, "HmacSHA1"));
            byte[] digest = mac.doFinal(ByteBuffer.allocate(8).putLong(counter).array());
            int offset = digest[digest.length - 1] & 15;
            int value = ((digest[offset] & 127) << 24) | ((digest[offset + 1] & 255) << 16)
                    | ((digest[offset + 2] & 255) << 8) | (digest[offset + 3] & 255);
            return value % 1_000_000;
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("MFA engine unavailable", exception);
        }
    }

    private static byte[] decode(String value) {
        if (value == null || value.isBlank()) return new byte[0];
        String normalized = value.strip().replace(" ", "").replace("=", "").toUpperCase(java.util.Locale.ROOT);
        var output = new java.io.ByteArrayOutputStream();
        int bits = 0, buffer = 0;
        for (char letter : normalized.toCharArray()) {
            int digit = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(letter);
            if (digit < 0) throw new IllegalStateException("Invalid administrator MFA secret encoding.");
            buffer = (buffer << 5) | digit;
            bits += 5;
            if (bits >= 8) { bits -= 8; output.write((buffer >> bits) & 255); }
        }
        return output.toByteArray();
    }

    private static ApiException invalid() { return new ApiException(ErrorCode.INVALID_CREDENTIALS); }
}
