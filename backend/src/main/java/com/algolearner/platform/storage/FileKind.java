package com.algolearner.platform.storage;

import java.util.List;

public enum FileKind {
    PDF(new Format("application/pdf", List.of("pdf"))),
    DOCX(new Format("application/vnd.openxmlformats-officedocument.wordprocessingml.document", List.of("docx"))),
    PPTX(new Format("application/vnd.openxmlformats-officedocument.presentationml.presentation", List.of("pptx"))),
    ZIP(new Format("application/zip", List.of("zip"))),
    IMAGE(new Format("image/png", List.of("png")), new Format("image/jpeg", List.of("jpg", "jpeg")));

    private final List<Format> formats;

    FileKind(Format... formats) {
        this.formats = List.of(formats);
    }

    public List<Format> formats() {
        return formats;
    }

    public record Format(String mimeType, List<String> extensions) { }
}
