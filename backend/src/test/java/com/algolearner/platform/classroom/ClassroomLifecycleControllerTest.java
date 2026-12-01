package com.algolearner.platform.classroom;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ClassroomLifecycleControllerTest {
    @Test
    void unarchiveEndpointAcceptsAuthenticatedActor() throws Exception {
        var service = mock(ClassroomService.class);
        var mvc = MockMvcBuilders.standaloneSetup(new ClassroomController(service)).build();
        var actorId = UUID.randomUUID();
        var classroomId = UUID.randomUUID();
        var authentication = new UsernamePasswordAuthenticationToken(actorId.toString(), null, List.of());

        mvc.perform(post("/api/v1/classrooms/{id}/unarchive", classroomId).principal(authentication))
                .andExpect(status().isNoContent());
        verify(service).unarchive(actorId, classroomId);
    }
}
