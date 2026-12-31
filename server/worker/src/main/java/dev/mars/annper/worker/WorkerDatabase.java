package dev.mars.annper.worker;

import dev.mars.annper.startup.BusinessProcess;
import jakarta.enterprise.inject.Produces;

class WorkerDatabase {
    @Produces
    BusinessProcess process() {
        return BusinessProcess.WORKER;
    }
}
