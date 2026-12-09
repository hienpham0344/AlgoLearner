package com.algolearner.platform.storage;

import java.time.Instant;
import java.util.List;
import java.util.Set;

public final class UploadPolicyDtos {
    private UploadPolicyDtos() { }

    public record UpdateUploadPolicy(Long maxUploadBytes, Long maxBytes, Set<FileKind> allowedKinds,
                                     List<String> allowedMimeTypes, String reason) { }

    public record UploadPolicyResponse(long maxUploadBytes, long maxBytes, List<FileKind> allowedKinds,
                                       List<String> allowedMimeTypes, Instant updatedAt,
                                       String updatedBy, String reason) { }
}
