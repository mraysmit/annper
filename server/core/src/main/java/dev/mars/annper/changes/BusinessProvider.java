package dev.mars.annper.changes;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** One server-selected business target. Only a new reservation permits execution. */
public interface BusinessProvider {

    record RowVersion(long id, long version) {}

    record Row(RowVersion key, Instant updatedAt, String updatedBy, Map<String, Object> fields) {
        public Row {
            fields = ChangeSet.snapshot(fields);
        }
    }

    /** The resulting keys and versions follow the original edit order, including generated keys. */
    record Result(Outcome outcome, List<RowVersion> rows) {
        public Result {
            rows = List.copyOf(rows);
            if (outcome == null || outcome == Outcome.IN_PROGRESS) throw new IllegalArgumentException("Missing outcome");
            if (outcome == Outcome.COMMITTED ? rows.isEmpty() : !rows.isEmpty()) {
                throw new IllegalArgumentException("Only a committed batch can return changed rows");
            }
        }
    }

    Optional<Row> read(String partition, long id);

    /** Execute once after OperationStore.reserve. Reconcile UNKNOWN through receipt, never through another write. */
    Result apply(Reservation.Accepted reservation, ChangeSet changes);

    /** Look for durable proof without executing writes. Missing proof leaves the outcome unknown. */
    Optional<Result> receipt(Operation operation);
}
