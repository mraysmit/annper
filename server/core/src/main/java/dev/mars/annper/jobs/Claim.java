package dev.mars.annper.jobs;

import java.util.UUID;

/**
 * A worker's right to run a job until its lease ends.
 *
 * @param admitted false if the job's version no longer admits work. Finish such a job without running it
 */
public record Claim(Job job, UUID token, boolean admitted) {}
