package dev.mars.annper.query;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** The host supplies the authenticated partition and the approved projection. */
public interface HubQueries {
    record Filter(long after, Long id, String status, String search, String region, Long customer,
                  LocalDate from, boolean hideCancelled) {}
    List<Map<String, Object>> read(String dataset, String region, boolean editor, Filter filter);
    void verify();
}
