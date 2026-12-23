package dev.mars.annper.adapter.store.postgres;

import dev.mars.annper.values.StoreUnavailable;
import java.sql.SQLException;
import java.util.function.Function;
import javax.sql.DataSource;

/** Runs each store method in a transaction of its own and sorts failures into outages and defects. */
record Database(DataSource source) {

    <T> T transaction(Function<Sql, T> work) {
        try (var connection = source.getConnection()) {
            connection.setAutoCommit(false);
            try {
                var result = work.apply(new Sql(connection));
                connection.commit();
                return result;
            } catch (Throwable failure) {
                try {
                    connection.rollback();
                } catch (SQLException lost) {
                    failure.addSuppressed(lost);
                }
                throw failure;
            }
        } catch (SQLException failure) {
            throw classify(failure);
        } catch (Sql.Failure failure) {
            throw classify(failure.getCause());
        }
    }

    private static RuntimeException classify(SQLException failure) {
        var state = failure.getSQLState();
        // 08 is a lost connection, 53 a server without resources and 57P a server that is stopping or starting.
        // The connection pool reports a timeout without any state.
        boolean outage = state == null || state.startsWith("08") || state.startsWith("53") || state.startsWith("57P");
        return outage ? new StoreUnavailable(failure)
                : new IllegalStateException("The platform database rejected a statement (SQL state " + state + ")", failure);
    }
}
