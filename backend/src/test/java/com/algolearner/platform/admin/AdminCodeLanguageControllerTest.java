package com.algolearner.platform.admin;

import org.junit.jupiter.api.Test;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AdminCodeLanguageControllerTest {

    @Test
    void controllerRequiresAdminRoleAndReturnsJudgeBackedLanguagesPlusDisabledCpp() throws Exception {
        var preAuthorize = AdminCodeLanguageController.class.getAnnotation(PreAuthorize.class);
        assertThat(preAuthorize).isNotNull();
        assertThat(preAuthorize.value()).isEqualTo("hasRole('ADMIN')");

        var controller = new AdminCodeLanguageController("eclipse-temurin:21-alpine", "python:3.11-alpine");
        var mvc = MockMvcBuilders.standaloneSetup(controller).build();

        mvc.perform(get("/api/v1/admin/code-languages"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.length()").value(3))
                .andExpect(jsonPath("$.data[0].id").value("JAVA"))
                .andExpect(jsonPath("$.data[0].enabled").value(true))
                .andExpect(jsonPath("$.data[0].judgeSupported").value(true))
                .andExpect(jsonPath("$.data[0].runtimeImage").value("eclipse-temurin:21-alpine"))
                .andExpect(jsonPath("$.data[0].defaultMemoryLimitMb").value(256))
                .andExpect(jsonPath("$.data[1].id").value("PYTHON"))
                .andExpect(jsonPath("$.data[1].enabled").value(true))
                .andExpect(jsonPath("$.data[1].judgeSupported").value(true))
                .andExpect(jsonPath("$.data[1].runtimeImage").value("python:3.11-alpine"))
                .andExpect(jsonPath("$.data[2].id").value("CPP"))
                .andExpect(jsonPath("$.data[2].enabled").value(false))
                .andExpect(jsonPath("$.data[2].judgeSupported").value(false));
    }
}
