package dev.mars.annper.authoring;

import dev.mars.annper.values.ApplicationId;
import dev.mars.annper.values.CorrelationId;
import dev.mars.annper.values.RequestContext;
import java.util.List;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.function.Function;

/** All decisions and effects of a Studio request share the same grant and publication snapshot. */
public interface StudioStore {
    Set<String> ALL_AREAS = Set.of("LAYOUT", "SECURITY", "CONNECTION");
    enum Role { ADMIN, CONFIGURATOR, SECURITY, DATABASE, SUPPORT, INTEGRATION, REVIEW_LAYOUT, REVIEW_SECURITY, REVIEW_CONNECTION }
    record Grant(String subject, Role role, String proposer, String approver, String grantId, String proposalReason) {}
    record Review(String area, String reviewer, String reason) {}
    record Draft(String generation, String digest, String content, Set<String> contributors, Set<String> areas,
                 List<Review> reviews) {}
    record Version(int number, String state, String digest) {}
    record Event(String time, String actor, String action, String detail, String reason) {}
    record SaveDiagnostic(String operation, String subjectRef, String dataset, int version,
                          String acceptedAt, String durationMs, String outcome, int checks, boolean delivered, String delivery) {}

    interface Transaction {
        String scheduledAt();
        void schedule(java.time.Instant when, String reason, String compiler);
        void cancel();
        Set<Role> roles();
        List<Grant> grants();
        void grant(String action, String subject, Role role, String grantId, String reason);
        void terminate(String subject);
        Draft draft();
        String published();
        long revision();
        List<Version> versions();
        List<Event> history();
        void replace(String content, Set<String> areas, Set<String> contributors);
        void review(String area, String reason);
        void invalidateReviews(String reference, String reason);
        void publish(String reason);
        void rollback(int version, String scheduledAt, String reason);
        void withdraw(int version, String scheduledAt, String reason);
        void audit(String action, String detail, String reason);
    }

    <T> T run(ApplicationId application, RequestContext by, Function<Transaction, T> action);
    /** Check current support access and audit this search in one transaction, including misses and denials. */
    List<SaveDiagnostic> diagnose(ApplicationId application, RequestContext by, CorrelationId reference);
    /** Recheck the candidate and current publication in the same transaction as activation. */
    void publishDue(ApplicationId application, String compiler, BiConsumer<Draft, String> verify);
}
