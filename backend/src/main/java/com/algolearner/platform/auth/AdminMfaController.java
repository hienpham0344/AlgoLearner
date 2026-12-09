package com.algolearner.platform.auth;

import static com.algolearner.platform.auth.AdminMfaDtos.*;
import com.algolearner.platform.common.dto.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseCookie;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("internal-auth")
@RequestMapping("/api/v1/auth/admin/mfa")
@Tag(name="Admin MFA",description="Password-bound, expiring MFA challenges; no application session exists until verification succeeds")
@io.swagger.v3.oas.annotations.responses.ApiResponses({
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode="200",description="Challenge, enrollment or verified session response"),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode="400",description="Invalid request data"),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode="401",description="Credentials, MFA proof or challenge invalid, expired, replayed or locked"),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode="403",description="Administrator authorization required"),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode="429",description="Account password attempts temporarily locked"),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode="503",description="MFA configuration unavailable")
})
public class AdminMfaController {
    private final AdminMfaService service;
    public AdminMfaController(AdminMfaService service) { this.service=service; }

    @PostMapping("/challenge")
    @Operation(summary="Validate Admin credentials and create a restricted five-minute MFA challenge")
    public ApiResponse<ChallengeView> challenge(@Valid @RequestBody AuthDtos.LoginRequest input,
            HttpServletRequest request,HttpServletResponse response) {
        noStore(response);
        return ApiResponse.success(service.challenge(input,request.getHeader("User-Agent")));
    }

    @PostMapping("/enrollment")
    @Operation(summary="Read the pending TOTP seed using a password-verified enrollment or factor-change challenge")
    public ApiResponse<EnrollmentView> enrollment(@Valid @RequestBody ChallengeToken input,HttpServletResponse response) {
        noStore(response);
        return ApiResponse.success(service.enrollment(input.challengeToken()));
    }

    @PostMapping("/verify")
    @Operation(summary="Verify TOTP and issue an MFA-authenticated Admin session; enrollment also returns one-time recovery codes")
    public ApiResponse<VerifiedView> verify(@Valid @RequestBody Verification input,
            HttpServletRequest request,HttpServletResponse response) {
        return complete(input,request,response);
    }

    @PostMapping("/recovery")
    @Operation(summary="Use one recovery code for an existing factor and issue an MFA-authenticated Admin session")
    public ApiResponse<VerifiedView> recovery(@Valid @RequestBody Verification input,
            HttpServletRequest request,HttpServletResponse response) {
        if(!input.code().matches("[A-Za-z0-9_-]{43}")) throw AdminMfaException.invalid();
        return complete(input,request,response);
    }

    @PostMapping("/change")
    @PreAuthorize("hasRole('ADMIN')")
    @SecurityRequirement(name="bearerAuth")
    @Operation(summary="Create a factor replacement challenge after password and current TOTP or recovery verification")
    public ApiResponse<ChallengeView> change(JwtAuthenticationToken principal,@Valid @RequestBody ChangeFactor input,
            HttpServletRequest request,HttpServletResponse response) {
        noStore(response);
        return ApiResponse.success(service.change(UUID.fromString(principal.getName()),input,request.getHeader("User-Agent")));
    }

    private ApiResponse<VerifiedView> complete(Verification input,HttpServletRequest request,HttpServletResponse response) {
        noStore(response);
        var result=service.verify(input);
        var auth=result.authentication();
        var cookie=ResponseCookie.from("algolearner_refresh",auth.refreshToken()).path("/api/v1/auth")
                .httpOnly(true).secure(request.isSecure()).sameSite("Strict");
        if(auth.rememberMe()) cookie.maxAge(auth.refreshExpiresIn());
        response.addHeader("Set-Cookie",cookie.build().toString());
        return ApiResponse.success(result);
    }
    private void noStore(HttpServletResponse response) { response.setHeader("Cache-Control","no-store"); }
}
