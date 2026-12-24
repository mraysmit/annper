import org.flywaydb.core.Flyway;

/** One-shot installer using the candidate's own driver, Flyway libraries and business migrations. */
class Migrate {
    public static void main(String[] args) {
        var flyway = Flyway.configure()
                .dataSource("jdbc:postgresql://business:5432/business", "postgres", System.getenv("BUSINESS_PASSWORD"))
                .locations("classpath:db/business")
                .load();
        flyway.migrate();
        flyway.validate();
    }
}
