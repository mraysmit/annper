package dev.mars.annper.host;

import dev.mars.annper.startup.BusinessProcess;
import jakarta.enterprise.inject.Produces;

class HostDatabase {
    @Produces
    BusinessProcess process() {
        return BusinessProcess.HOST;
    }
}
