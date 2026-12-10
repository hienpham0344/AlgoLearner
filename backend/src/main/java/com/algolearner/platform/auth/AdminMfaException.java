package com.algolearner.platform.auth;

import com.algolearner.platform.common.exception.AppException;
import org.springframework.http.HttpStatus;

final class AdminMfaException extends AppException {
    AdminMfaException(String code, HttpStatus status, String message) { super(message, status, code); }
    static AdminMfaException invalid() {
        return new AdminMfaException("MFA_VERIFICATION_FAILED", HttpStatus.UNAUTHORIZED, "Multi-factor verification failed or expired.");
    }
}
