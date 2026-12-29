package dev.mars.annper.adapter.store.conformance;

import dev.mars.annper.access.SessionStore;
import dev.mars.annper.changes.OperationStore;
import dev.mars.annper.jobs.JobStore;
import dev.mars.annper.release.ReleaseStore;

/** One program's view of the platform database, with connections of its own. */
public record Stores(ReleaseStore releases, OperationStore operations, JobStore jobs, SessionStore sessions) {}
