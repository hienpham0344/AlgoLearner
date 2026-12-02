package com.algolearner.platform.assignment;

import com.algolearner.platform.common.dto.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Profile("!mock")
@RequestMapping("/api/v1/assignments")
@RequiredArgsConstructor
@Tag(name = "Classroom Assignments", description = "Teacher assignment review queue API (Module 4.6)")
@SecurityRequirement(name = "bearerAuth")
public class TeacherReviewQueueController {

    private final AssignmentService service;

    @GetMapping("/review-queue")
    @Operation(summary = "List submitted assignment attempts awaiting manual review across the Teacher's active classrooms")
    public PageResponse<AssignmentDtos.ReviewQueueItemView> reviewQueue(
            Authentication auth,
            @RequestParam(required = false) UUID classroomId,
            @RequestParam(required = false) String q,
            @PageableDefault(size = 20) Pageable pageable
    ) {
        return service.teacherReviewQueue(UUID.fromString(auth.getName()), classroomId, q, pageable);
    }
}
