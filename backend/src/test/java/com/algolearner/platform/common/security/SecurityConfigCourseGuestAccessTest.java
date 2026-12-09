package com.algolearner.platform.common.security;

import static org.mockito.Mockito.mock;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;

import com.algolearner.platform.common.dto.ApiResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;

@SpringJUnitWebConfig(SecurityConfigCourseGuestAccessTest.TestWebConfig.class)
class SecurityConfigCourseGuestAccessTest {

    @Configuration
    @EnableWebMvc
    @org.springframework.security.config.annotation.web.configuration.EnableWebSecurity
    @Import(SecurityConfig.class)
    static class TestWebConfig {
        @Bean AccountAccess accountAccess() { return mock(AccountAccess.class); }
        @Bean JwtDecoder jwtDecoder() { return mock(JwtDecoder.class); }
        @Bean ObjectMapper objectMapper() { return new ObjectMapper().findAndRegisterModules(); }
        @Bean ProbeCoursesController probeCoursesController() { return new ProbeCoursesController(); }
    }

    @RestController
    @RequestMapping("/api/v1/courses")
    static class ProbeCoursesController {
        @GetMapping
        String catalog() { return "ok"; }

        @GetMapping("/{courseId}")
        String detail(@PathVariable UUID courseId) { return courseId.toString(); }

        @GetMapping("/contributions")
        ApiResponse<String> contributions() { return ApiResponse.success("secret"); }

        @GetMapping("/{courseId}/contribution")
        ApiResponse<String> singleContribution(@PathVariable UUID courseId) { return ApiResponse.success("secret"); }

        @GetMapping("/enrollments/me")
        ApiResponse<String> enrollments() { return ApiResponse.success("secret"); }

        @PostMapping
        ApiResponse<String> create() { return ApiResponse.success("created"); }
    }

    @Test
    void requiresAuthenticationForCatalogDetailAndLearnerActions(
            WebApplicationContext wac) throws Exception {
        MockMvc mvc = MockMvcBuilders.webAppContextSetup(wac).apply(springSecurity()).build();
        UUID courseId = UUID.randomUUID();

        mvc.perform(get("/api/v1/courses")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/courses/{id}", courseId)).andExpect(status().isUnauthorized());
        for (String role : java.util.List.of("STUDENT", "TEACHER", "ADMIN")) {
            var authenticated = user(UUID.randomUUID().toString()).roles(role);
            mvc.perform(get("/api/v1/courses").with(authenticated)).andExpect(status().isOk());
            mvc.perform(get("/api/v1/courses/{id}", courseId).with(authenticated)).andExpect(status().isOk());
        }

        mvc.perform(get("/api/v1/courses/contributions")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/courses/{id}/contribution", courseId)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/courses/enrollments/me")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/courses").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized());
    }
}
