package com.algolearner.platform.course;

import static com.algolearner.platform.course.CourseDtos.*;

import com.algolearner.platform.common.security.AccountAccess;
import com.algolearner.platform.storage.*;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.*;
import org.springframework.transaction.annotation.*;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.io.*;
import java.security.*;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;

/**
 * Course-specific private image ledger using the platform's validator, object storage, scanner and
 * cleanup queue.
 */
@Service
@Profile("!mock")
public class CourseImageService {
    public record ImageView(UUID id, String name, String mediaType, long size, String contentUrl) {}

    private record Image(
            UUID id,
            UUID courseId,
            String key,
            String name,
            String mediaType,
            long size,
            String state) {}

    private final JdbcTemplate jdbc;
    private final PublicCourseRepository courses;
    private final CourseAccessPolicy access;
    private final AccountAccess accounts;
    private final FileRecordService fileRecords;
    private final PrivateObjectStorage objects;
    private final MalwareScanner scanner;
    private final StorageCleanupQueue cleanupQueue;
    private final FileValidator validator;
    private final Clock clock;
    private final long maxBytes;
    private final TransactionTemplate writes;

    public CourseImageService(
            JdbcTemplate jdbc,
            PublicCourseRepository courses,
            CourseAccessPolicy access,
            AccountAccess accounts,
            FileRecordService fileRecords,
            PrivateObjectStorage objects,
            MalwareScanner scanner,
            FileValidator validator,
            StorageCleanupQueue cleanupQueue,
            PlatformTransactionManager manager,
            Clock clock,
            @Value("${app.course.images.max-bytes:5242880}") long maxBytes) {
        if (maxBytes < 1 || maxBytes > 20L * 1024 * 1024)
            throw new IllegalArgumentException("Invalid course image limit");
        this.jdbc = jdbc;
        this.courses = courses;
        this.access = access;
        this.accounts = accounts;
        this.fileRecords = fileRecords;
        this.objects = objects;
        this.scanner = scanner;
        this.validator = validator;
        this.cleanupQueue = cleanupQueue;
        this.clock = clock;
        this.maxBytes = maxBytes;
        this.writes = new TransactionTemplate(manager);
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public ImageView upload(UUID actor, UUID courseId, MultipartFile file) {
        requireAuthor(actor, courseId, false);
        if (file == null) throw CourseException.invalid("Image file is required");
        var policy = fileRecords.uploadPolicy();
        if (!policy.allowedKinds().contains(FileKind.IMAGE)) throw rejected();
        final ValidatedFile validated;
        try (var input = file.getInputStream()) {
            validated =
                    validator.validate(
                            file.getOriginalFilename(),
                            input,
                            Math.min(maxBytes, policy.maxBytes()));
        } catch (IOException error) {
            throw new StorageException(
                    "FILE_READ_FAILED", HttpStatus.BAD_REQUEST, "Image could not be read");
        }
        if (validated.kind() != FileKind.IMAGE || !policy.allows(validated.kind(), validated.mediaType())) throw rejected();
        byte[] bytes = validated.bytes();
        UUID id = UUID.randomUUID();
        String key = actor + "/" + id;
        writes.executeWithoutResult(
                status -> {
                    requireAuthor(actor, courseId, true);
                    var current = fileRecords.uploadPolicy();
                    if (!current.allows(FileKind.IMAGE, validated.mediaType())
                            || bytes.length > current.maxBytes()) throw rejected();
                    jdbc.update(
                            "INSERT INTO"
                                + " tbl_public_course_image(id,course_id,uploader_id,object_key,file_name,media_type,byte_size,sha256,state,created_at,updated_at)"
                                + " VALUES(?,?,?,?,?,?,?,?,'PENDING',?,?)",
                            id,
                            courseId,
                            actor,
                            key,
                            validated.name(),
                            validated.mediaType(),
                            bytes.length,
                            checksum(bytes),
                            Timestamp.from(clock.instant()),
                            Timestamp.from(clock.instant()));
                });
        try {
            objects.upload(key, validated.mediaType(), bytes);
            scanner.requireClean(bytes);
            writes.executeWithoutResult(
                    status -> {
                        requireAuthor(actor, courseId, true);
                        var current = fileRecords.uploadPolicy();
                        if (!current.allows(FileKind.IMAGE, validated.mediaType())
                                || bytes.length > current.maxBytes()) throw rejected();
                        if (jdbc.update(
                                        "UPDATE tbl_public_course_image SET"
                                            + " state='READY',updated_at=? WHERE id=? AND"
                                            + " state='PENDING'",
                                        Timestamp.from(clock.instant()),
                                        id)
                                != 1)
                            throw new StorageException(
                                    "FILE_NOT_READY",
                                    HttpStatus.CONFLICT,
                                    "Image upload is no longer active");
                    });
        } catch (RuntimeException error) {
            writes.executeWithoutResult(
                    status -> {
                        jdbc.update(
                                "UPDATE tbl_public_course_image SET state='REJECTED',updated_at=?"
                                    + " WHERE id=? AND state='PENDING'",
                                Timestamp.from(clock.instant()),
                                id);
                        cleanup(key);
                    });
            org.slf4j.LoggerFactory.getLogger(CourseImageService.class)
                    .warn("COURSE_IMAGE_UPLOAD_FAILED imageId={}", id);
            throw error;
        }
        return view(require(id, courseId));
    }

    @Transactional(readOnly = true)
    public ImageView read(UUID actor, UUID courseId, UUID imageId) {
        String role = accounts.activeRole(actor);
        var course = courses.course(courseId, false).orElseThrow(CourseException::notFound);
        var image = require(imageId, courseId);
        if (!image.state().equals("READY"))
            throw CourseException.conflict("FILE_NOT_READY", "Image is not ready");
        if (role.equals("ADMIN") || role.equals("TEACHER") && course.authorId().equals(actor))
            return view(image);
        access.learner(actor);
        var permission =
                CourseAccessPolicy.access(
                        course,
                        courses.enrollment(actor, courseId, false)
                                .filter(PublicCourseRepository.EnrollmentRow::active)
                                .orElse(null));
        if (permission == CourseAccessPolicy.Access.NONE
                || permission == CourseAccessPolicy.Access.LOCKED)
            throw CourseException.forbidden("Course image is unavailable");
        boolean referenced =
                courses.lessons(courseId).stream()
                        .filter(l -> permission == CourseAccessPolicy.Access.FULL || l.preview())
                        .flatMap(l -> l.blocks().stream())
                        .anyMatch(
                                b ->
                                        b.type() == BlockType.IMAGE
                                                && (imageId.equals(b.imageFileId())
                                                        || url(courseId, imageId)
                                                                .equals(b.imageUrl())));
        if (!referenced)
            throw CourseException.notFound(
                    "COURSE_IMAGE_NOT_FOUND", "Image is not part of accessible course content");
        return view(image);
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public void download(UUID actor, UUID courseId, UUID imageId, OutputStream output)
            throws IOException {
        var metadata = read(actor, courseId, imageId);
        var image = require(imageId, courseId);
        objects.download(
                image.key(),
                new OutputStream() {
                    long written;

                    public void write(int value) throws IOException {
                        if (++written > metadata.size())
                            throw new IOException("Image exceeds recorded size");
                        output.write(value);
                    }

                    public void write(byte[] b, int off, int len) throws IOException {
                        if (written + len > metadata.size())
                            throw new IOException("Image exceeds recorded size");
                        output.write(b, off, len);
                        written += len;
                    }
                });
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public CourseContent normalize(UUID courseId, CourseContent input) {
        var historic = new HashSet<String>();
        courses.course(courseId, false)
                .ifPresent(
                        course -> {
                            collectLegacy(courses.liveContent(course), historic);
                            courses.latestRevision(courseId)
                                    .ifPresent(r -> collectLegacy(r.snapshot(), historic));
                        });
        var lessons =
                input.lessons().stream()
                        .map(
                                l ->
                                        new LessonContent(
                                                l.id(),
                                                l.title(),
                                                l.estimatedMinutes(),
                                                l.prerequisiteNote(),
                                                l.preview(),
                                                l.blocks().stream()
                                                        .map(
                                                                block ->
                                                                        normalizeBlock(
                                                                                courseId, block,
                                                                                historic))
                                                        .toList()))
                        .toList();
        return new CourseContent(
                input.title(),
                input.description(),
                input.level(),
                input.topic(),
                input.estimatedMinutes(),
                lessons,
                input.quizzes());
    }

    private Block normalizeBlock(UUID course, Block b, Set<String> historic) {
        if (b.type() != BlockType.IMAGE) return b;
        UUID id = b.imageFileId();
        if (id == null
                && b.imageUrl() != null
                && b.imageUrl().startsWith("/api/v1/courses/" + course + "/images/")) {
            String raw =
                    b.imageUrl().substring(("/api/v1/courses/" + course + "/images/").length());
            try {
                if (raw.endsWith("/content"))
                    id = UUID.fromString(raw.substring(0, raw.length() - 8));
            } catch (IllegalArgumentException error) {
                throw CourseException.invalid("Image reference is invalid");
            }
        }
        if (id == null) {
            if (historic.contains(b.imageUrl())) return b;
            throw CourseException.invalid("Upload a managed course image before linking it");
        }
        var image = require(id, course);
        if (!image.state().equals("READY"))
            throw CourseException.conflict("FILE_NOT_READY", "Image is not ready");
        String route = url(course, id);
        if (b.imageUrl() != null && !b.imageUrl().equals(route))
            throw CourseException.invalid("Image URL does not match its managed file");
        return new Block(
                b.type(),
                b.text(),
                b.code(),
                b.language(),
                route,
                b.alt(),
                b.problemId(),
                b.quizId(),
                id);
    }

    private void collectLegacy(CourseContent content, Set<String> urls) {
        content.lessons().stream()
                .flatMap(l -> l.blocks().stream())
                .filter(
                        b ->
                                b.type() == BlockType.IMAGE
                                        && b.imageFileId() == null
                                        && b.imageUrl() != null
                                        && b.imageUrl().startsWith("https://"))
                .forEach(b -> urls.add(b.imageUrl()));
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void beforeDelete(UUID courseId) {
        jdbc.query(
                        "SELECT object_key FROM tbl_public_course_image WHERE course_id=?",
                        (r, n) -> r.getString(1),
                        courseId)
                .forEach(this::cleanup);
    }

    @Transactional
    public void cleanupAbandoned() {
        var stale =
                jdbc.query(
                        "SELECT id,object_key FROM tbl_public_course_image WHERE state='PENDING'"
                            + " AND created_at<? ORDER BY created_at,id LIMIT 100 FOR UPDATE SKIP LOCKED",
                        (r, n) -> Map.entry(r.getObject(1, UUID.class), r.getString(2)),
                        Timestamp.from(clock.instant().minusSeconds(3600)));
        for (var item : stale) {
            jdbc.update(
                    "UPDATE tbl_public_course_image SET state='REJECTED',updated_at=? WHERE id=?",
                    Timestamp.from(clock.instant()),
                    item.getKey());
            cleanup(item.getValue());
        }
    }

    private void cleanup(String key) {
        cleanupQueue.enqueueInCurrentTransaction(key);
    }

    private Image require(UUID image, UUID course) {
        return jdbc
                .query(
                        "SELECT id,course_id,object_key,file_name,media_type,byte_size,state FROM"
                            + " tbl_public_course_image WHERE id=? AND course_id=?",
                        (r, n) ->
                                new Image(
                                        r.getObject(1, UUID.class),
                                        r.getObject(2, UUID.class),
                                        r.getString(3),
                                        r.getString(4),
                                        r.getString(5),
                                        r.getLong(6),
                                        r.getString(7)),
                        image,
                        course)
                .stream()
                .findFirst()
                .orElseThrow(
                        () ->
                                CourseException.notFound(
                                        "COURSE_IMAGE_NOT_FOUND", "Course image not found"));
    }

    private void requireAuthor(UUID actor, UUID courseId, boolean lock) {
        String role = accounts.activeRole(actor);
        var course = courses.course(courseId, lock).orElseThrow(CourseException::notFound);
        if (!(role.equals("ADMIN") || role.equals("TEACHER") && course.authorId().equals(actor)))
            throw CourseException.forbidden("Course author required");
        if (course.status() == Publication.ARCHIVED)
            throw CourseException.conflict(
                    "COURSE_STATE_CONFLICT", "Archived course cannot accept image uploads");
    }

    private ImageView view(Image i) {
        return new ImageView(i.id(), i.name(), i.mediaType(), i.size(), url(i.courseId(), i.id()));
    }

    static String url(UUID course, UUID image) {
        return "/api/v1/courses/" + course + "/images/" + image + "/content";
    }

    private static StorageException rejected() {
        return new StorageException(
                "FILE_POLICY_REJECTED",
                HttpStatus.UNPROCESSABLE_ENTITY,
                "Only validated PNG/JPEG images allowed by upload policy are accepted");
    }

    private static String checksum(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
