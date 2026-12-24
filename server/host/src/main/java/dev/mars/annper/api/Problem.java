package dev.mars.annper.api;

import java.util.List;
import org.eclipse.microprofile.openapi.annotations.media.Schema;

/** Safe for clients. Only published field paths and fixed descriptions belong here. */
@Schema(requiredProperties = {"type", "status", "code", "title", "detail", "correlationId", "retryable", "outcome", "issues"})
public record Problem(String type, int status, String code, String title, String detail,
                      @Schema(format = "uuid") String correlationId, boolean retryable,
                      @Schema(enumeration = {"rejected", "conflict", "failed", "unknown"}) String outcome,
                      List<Issue> issues) {
    public static final String MEDIA = "application/problem+json";

    @Schema(requiredProperties = {"path", "code", "message"})
    public record Issue(String path, String code, String message) {}
}
