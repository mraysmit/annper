package dev.mars.annper.preferences;

import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.Digest;
import dev.mars.annper.values.SubjectId;
import java.util.List;
import java.util.UUID;

/** The first slice has one Orders entry in the Daily menu, with no screen subkey. */
public interface WorkspaceStore {
    record Scope(SubjectId subject, ApplicationId application, int version, long publication, Digest digest) {}
    record Saved(long revision, String content, boolean stale) {}
    record Notice(UUID id, String text, String type, int priority) {}

    Saved filters(Scope scope);
    /** Null content resets the preference and retains the revision to reject stale writes. */
    Saved replace(Scope scope, long revision, String content);
    List<Notice> inbox(Scope scope);
    boolean acknowledge(Scope scope, UUID message);
}
