package com.algolearner.platform.admin;

import com.algolearner.platform.classroom.ClassroomDtos;
import com.algolearner.platform.classroom.ClassroomService;
import com.algolearner.platform.common.dto.ApiResponse;
import com.algolearner.platform.common.dto.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

/** Admin context for the existing transactional classroom lifecycle. */
@RestController
@Profile("!mock")
@RequestMapping("/api/v1/admin/classrooms")
@PreAuthorize("hasRole('ADMIN')")
@SecurityRequirement(name = "bearerAuth")
public class ClassroomAdministrationController {
    private final ClassroomService classrooms;

    public ClassroomAdministrationController(ClassroomService classrooms) { this.classrooms = classrooms; }

    @GetMapping
    @Operation(summary = "List classrooms across the system")
    public PageResponse<ClassroomDtos.View> list(Authentication auth, @PageableDefault(size = 20) Pageable page) {
        return classrooms.list(actor(auth), page);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Read any classroom as administrator")
    public ApiResponse<ClassroomDtos.View> get(Authentication auth, @PathVariable UUID id) {
        return ApiResponse.success(classrooms.get(actor(auth), id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a classroom with one active Teacher owner")
    public ApiResponse<ClassroomDtos.View> create(Authentication auth, @Valid @RequestBody ClassroomDtos.Create input) {
        if (input.ownerId() == null) throw new com.algolearner.platform.common.exception.ApiException(
                com.algolearner.platform.common.exception.ErrorCode.VALIDATION_FAILED, "Teacher owner is required.");
        return ApiResponse.success(classrooms.create(actor(auth), input));
    }

    @PatchMapping("/{id}")
    @Operation(summary = "Update classroom details")
    public ApiResponse<ClassroomDtos.View> update(Authentication auth, @PathVariable UUID id,
            @Valid @RequestBody ClassroomDtos.Update input) {
        return ApiResponse.success(classrooms.update(actor(auth), id, input));
    }

    @PostMapping("/{id}/transfer-owner")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Transfer ownership atomically to an active Teacher")
    public void transfer(Authentication auth, @PathVariable UUID id, @Valid @RequestBody ClassroomDtos.TransferOwner input) {
        classrooms.transferOwner(actor(auth), id, input.targetTeacherId());
    }

    @PostMapping("/{id}/archive")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Archive a classroom while retaining learning history")
    public void archive(Authentication auth, @PathVariable UUID id) { classrooms.archive(actor(auth), id); }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete a classroom only when no protected related data exists")
    public void delete(Authentication auth, @PathVariable UUID id) { classrooms.delete(actor(auth), id); }

    private static UUID actor(Authentication auth) { return UUID.fromString(auth.getName()); }
}
