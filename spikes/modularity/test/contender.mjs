import { parentPort,workerData } from 'node:worker_threads';
import { connect } from '../server/store/sqlite.mjs';
import { tick } from '../server/worker/jobs.mjs';
import { catalogue } from '../local/catalogue.mjs';

const {path,now,gate}=workerData;
const db=connect(path);
try {
  parentPort.postMessage('ready');
  Atomics.wait(gate,0,0,10000);
  tick({db,catalogue,now});
} finally {db.close();}
