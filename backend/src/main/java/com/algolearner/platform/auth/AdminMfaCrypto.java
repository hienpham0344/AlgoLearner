package com.algolearner.platform.auth;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** The dedicated key is supplied externally; ciphertext authenticates its account identity. */
final class AdminMfaCrypto {
    private final SecretKeySpec key;
    private final SecureRandom random = new SecureRandom();
    AdminMfaCrypto(String encodedKey) {
        byte[] bytes;
        try { bytes = Base64.getDecoder().decode(encodedKey); }
        catch (IllegalArgumentException error) { throw new IllegalArgumentException("MFA_ENCRYPTION_KEY must encode 32 bytes"); }
        if (bytes.length != 32) throw new IllegalArgumentException("MFA_ENCRYPTION_KEY must encode 32 bytes");
        key = new SecretKeySpec(bytes, "AES");
    }
    String encrypt(UUID accountId, String secret) {
        byte[] nonce = new byte[12]; random.nextBytes(nonce);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(128, nonce));
            cipher.updateAAD(accountId.toString().getBytes(StandardCharsets.US_ASCII));
            byte[] ciphertext = cipher.doFinal(secret.getBytes(StandardCharsets.UTF_8));
            byte[] packed = Arrays.copyOf(nonce, nonce.length + ciphertext.length);
            System.arraycopy(ciphertext, 0, packed, nonce.length, ciphertext.length);
            return Base64.getEncoder().encodeToString(packed);
        } catch (java.security.GeneralSecurityException error) { throw new IllegalStateException("MFA encryption unavailable", error); }
    }
    String decrypt(UUID accountId, String encoded) {
        try {
            byte[] packed = Base64.getDecoder().decode(encoded);
            if (packed.length < 29) throw new IllegalArgumentException();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Arrays.copyOf(packed, 12)));
            cipher.updateAAD(accountId.toString().getBytes(StandardCharsets.US_ASCII));
            return new String(cipher.doFinal(packed, 12, packed.length - 12), StandardCharsets.UTF_8);
        } catch (java.security.GeneralSecurityException | IllegalArgumentException error) {
            throw new IllegalStateException("MFA seed cannot be decrypted");
        }
    }
}
