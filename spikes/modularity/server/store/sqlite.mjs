import { DatabaseSync } from 'node:sqlite';

// This spike keeps provider records and operation receipts in one transactional store.
export function connect(file) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS documents(
      collection TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL,
      PRIMARY KEY(collection,id)) STRICT;`);
  const read = db.prepare('SELECT json FROM documents WHERE collection=? AND id=?');
  const list = db.prepare('SELECT json FROM documents WHERE collection=? ORDER BY rowid');
  const write = db.prepare('INSERT INTO documents VALUES(?,?,?) ON CONFLICT(collection,id) DO UPDATE SET json=excluded.json');
  const remove = db.prepare('DELETE FROM documents WHERE collection=? AND id=?');
  return {
    get(collection,id) {
      const item = read.get(collection,id);
      return item && JSON.parse(item.json);
    },
    all: collection => list.all(collection).map(row=>JSON.parse(row.json)),
    put(collection,id,value) {
      if (write.run(collection,id,JSON.stringify(value)).changes !== 1) throw Error('affected count');
    },
    remove: (collection,id) => remove.run(collection,id).changes,
    transaction(work) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = work();
        if (result?.then) throw Error('asynchronous transaction');
        db.exec('COMMIT');
        return result;
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    close: () => db.close(),
  };
}
