package dev.mars.annper.adapter.store.conformance;

/** A real database server of one product. Each adapter supplies its own. */
public interface Engine extends AutoCloseable {

    /** Connects to the migrated database, as another program would. */
    Stores open();

    /** Ends the server without warning, as a power failure would. */
    void kill();

    /** Starts the server after {@link #kill}. Stores opened earlier need not work again. */
    void restart();

    /** Backs up the database, restores the backup into a new database and connects to that. */
    Stores restoreBackup();

    /** Creates another, empty database. */
    Schema emptyDatabase();

    @Override
    void close();

    interface Schema {
        /** Brings the database to the current version, as the programs do when they start. */
        void forward();

        /** Runs the script that undoes the newest version, or throws if the script refuses. */
        void back();

        Stores open();
    }
}
