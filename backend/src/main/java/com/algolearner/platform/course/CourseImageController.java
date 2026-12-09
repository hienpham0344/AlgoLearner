package com.algolearner.platform.course;

import com.algolearner.platform.common.dto.ApiResponse;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;

import org.springframework.context.annotation.Profile;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.util.UUID;

@RestController
@Profile("!mock")
@RequestMapping("/api/v1/courses/{courseId}/images")
@Tag(name = "Public Course Images")
@SecurityRequirement(name = "bearerAuth")
public class CourseImageController {
    private final CourseImageService images;

    public CourseImageController(CourseImageService images) {
        this.images = images;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @ApiResponses({
        @io.swagger.v3.oas.annotations.responses.ApiResponse(
                responseCode = "201",
                description = "Validated image is READY"),
        @io.swagger.v3.oas.annotations.responses.ApiResponse(
                responseCode = "403",
                description = "Active course author or Admin required"),
        @io.swagger.v3.oas.annotations.responses.ApiResponse(
                responseCode = "409",
                description = "Course is archived or upload is no longer active"),
        @io.swagger.v3.oas.annotations.responses.ApiResponse(
                responseCode = "413",
                description = "Upload exceeds image or global file limit"),
        @io.swagger.v3.oas.annotations.responses.ApiResponse(
                responseCode = "422",
                description = "Image validation, policy or malware check rejected the file")
    })
    @Operation(
            summary = "Upload a validated private course image",
            description =
                    "Active course author or Admin only; global upload policy, structural PNG/JPEG"
                            + " validation and malware scanning must succeed before READY.")
    public ApiResponse<CourseImageService.ImageView> upload(
            Authentication actor, @PathVariable UUID courseId, @RequestPart MultipartFile file) {
        return ApiResponse.success(images.upload(UUID.fromString(actor.getName()), courseId, file));
    }

    @GetMapping("/{imageId}/content")
    @ApiResponses({
        @io.swagger.v3.oas.annotations.responses.ApiResponse(
                responseCode = "200",
                description = "Private PNG/JPEG bytes with no-store headers"),
        @io.swagger.v3.oas.annotations.responses.ApiResponse(
                responseCode = "403",
                description = "Course is unavailable to this learner"),
        @io.swagger.v3.oas.annotations.responses.ApiResponse(
                responseCode = "404",
                description = "Image is absent from accessible live content"),
        @io.swagger.v3.oas.annotations.responses.ApiResponse(
                responseCode = "409",
                description = "Image is not READY")
    })
    @Operation(
            summary = "Read a managed course image",
            description =
                    "Author/Admin may preview; learners need access to a current approved lesson or"
                        + " its preview containing this exact image. Draft/unreferenced images are"
                        + " private.")
    public ResponseEntity<StreamingResponseBody> content(
            Authentication actor, @PathVariable UUID courseId, @PathVariable UUID imageId) {
        UUID id = UUID.fromString(actor.getName());
        var image = images.read(id, courseId, imageId);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(image.mediaType()))
                .contentLength(image.size())
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header("X-Content-Type-Options", "nosniff")
                .header("Content-Security-Policy", "sandbox; default-src 'none'")
                .body(out -> images.download(id, courseId, imageId, out));
    }
}
