import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as pause } from 'node:timers/promises';

export async function withHost(run) {
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java';
  const host = spawn(java, ['-jar', 'target/quarkus-app/quarkus-run.jar'], {
    cwd: new URL('./', import.meta.url), windowsHide: true, stdio: ['ignore', 'pipe', 'inherit']
  });
  const stopped = new Promise(resolve => host.once('close', resolve));
  const output = createInterface({ input: host.stdout });
  const deadline = AbortSignal.timeout(45000);
  try {
    const base = await new Promise((resolve, reject) => {
      host.once('error', reject);
      stopped.then(() => reject(new Error('Java stopped before accepting connections')));
      deadline.addEventListener('abort', () => reject(deadline.reason), { once: true });
      output.on('line', line => {
        const url = line.match(/Listening on: (http:\/\/127\.0\.0\.1:\d+)/);
        if (url) resolve(url[1]);
        if (/ERROR|WARN/.test(line)) console.error(line);
      });
    });
    for (;;) {
      const ready = await fetch(base + '/q/health/ready', { signal: deadline });
      if (ready.ok && (await ready.json()).status === 'UP') break;
      await pause(100, undefined, { signal: deadline });
    }
    return await run(base);
  } finally {
    output.close();
    if (host.exitCode === null && host.signalCode === null) host.kill('SIGKILL');
    await stopped;
  }
}
