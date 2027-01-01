package dev.mars.annper.query;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** The host supplies the authenticated partition and the approved projection. */
public interface HubQueries {
    int PAGE_SIZE = 50;

    record Filter(long after, Long id, String status, String search, String region, Long customer,
                  LocalDate from, boolean hideCancelled, Long product, boolean lookup) {
        public Filter(long after, Long id, String status, String search, String region, Long customer,
                      LocalDate from, boolean hideCancelled, Long product) {
            this(after, id, status, search, region, customer, from, hideCancelled, product, false);
        }
        public Filter(long after, Long id, String status, String search, String region, Long customer,
                      LocalDate from, boolean hideCancelled) {
            this(after, id, status, search, region, customer, from, hideCancelled, null);
        }
    }
    List<Map<String, Object>> read(String dataset, String region, boolean editor, Filter filter);
    void verify();
}
