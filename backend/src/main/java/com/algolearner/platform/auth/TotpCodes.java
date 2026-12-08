package com.algolearner.platform.auth;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Locale;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** RFC 6238 SHA-1 TOTP: six decimal digits, thirty-second step. */
final class TotpCodes {
    private static final String ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    private static final SecureRandom RANDOM = new SecureRandom();
    private TotpCodes() { }
    static String newSecret() {
        byte[] bytes = new byte[20]; RANDOM.nextBytes(bytes);
        StringBuilder result = new StringBuilder(32);
        int buffer = 0, bits = 0;
        for (byte value : bytes) {
            buffer = (buffer << 8) | (value & 255); bits += 8;
            while (bits >= 5) { bits -= 5; result.append(ALPHABET.charAt((buffer >>> bits) & 31)); }
        }
        return result.toString();
    }
    static long acceptedStep(String secret, String candidate, Instant now, long previousStep) {
        if (candidate == null || !candidate.matches("[0-9]{6}")) return -1;
        long current = now.getEpochSecond() / 30;
        for (long step = current - 1; step <= current + 1; step++) {
            if (step > previousStep && MessageDigest.isEqual(code(secret, step).getBytes(StandardCharsets.US_ASCII),
                    candidate.getBytes(StandardCharsets.US_ASCII))) return step;
        }
        return -1;
    }
    static String code(String secret, long step) {
        try {
            byte[] bytes = new byte[secret.length() * 5 / 8];
            int buffer = 0, bits = 0, index = 0;
            for (char character : secret.toCharArray()) {
                int value = ALPHABET.indexOf(character);
                if (value < 0) throw new IllegalArgumentException("Invalid TOTP seed");
                buffer = (buffer << 5) | value; bits += 5;
                if (bits >= 8) { bits -= 8; bytes[index++] = (byte) (buffer >>> bits); }
            }
            Mac mac = Mac.getInstance("HmacSHA1");
            mac.init(new SecretKeySpec(bytes, "HmacSHA1"));
            byte[] hash = mac.doFinal(ByteBuffer.allocate(8).putLong(step).array());
            int offset = hash[hash.length - 1] & 15;
            int binary = ((hash[offset] & 127) << 24) | ((hash[offset + 1] & 255) << 16)
                    | ((hash[offset + 2] & 255) << 8) | (hash[offset + 3] & 255);
            return String.format(Locale.ROOT, "%06d", binary % 1_000_000);
        } catch (java.security.GeneralSecurityException error) {
            throw new IllegalStateException("TOTP cryptography unavailable", error);
        }
    }
}
