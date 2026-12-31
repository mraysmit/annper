package dev.mars.annper.startup;

import java.util.Map;
import java.util.Optional;

/** Fixed by the program's CDI module. Configuration cannot turn a worker into an editor. */
public enum BusinessProcess {
    HOST, WORKER;

    Map<String, String> credentials(Settings.Business config) {
        if (this == WORKER) {
            if (config.editor().isPresent() || config.eu().isPresent() || config.uk().isPresent())
                throw new IllegalArgumentException("Host business credentials are forbidden on the worker");
            return Map.of("ops_worker", required(config.receipt(), "receipt"));
        }
        if (config.receipt().isPresent())
            throw new IllegalArgumentException("Worker business credentials are forbidden on the host");
        return Map.of("eu_editor", required(config.editor(), "editor"),
                "eu_reader", required(config.eu(), "eu"), "uk_reader", required(config.uk(), "uk"));
    }

    private static String required(Optional<String> password, String name) {
        return password.filter(value -> !value.isBlank()).orElseThrow(() ->
                new IllegalArgumentException("annper.business." + name + " is required"));
    }
}
