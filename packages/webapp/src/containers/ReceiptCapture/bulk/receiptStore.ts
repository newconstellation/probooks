import type { BulkReceipt } from './bulkUtils';

/**
 * Keeps a bulk batch in the browser (IndexedDB) so closing the tab or
 * reloading does not lose an afternoon of sorting. One store per business.
 * If the browser blocks storage, the page still works for the open tab.
 */
const DB_NAME = 'probooks-bulk-receipts';
const DB_VERSION = 1;
const ROWS = 'rows';
const FILES = 'files';

interface StoredRow {
  key: string;
  organizationId: string;
  receipt: BulkReceipt;
}

interface StoredFile {
  key: string;
  file: Blob;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('no-indexeddb'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(ROWS)) {
        db.createObjectStore(ROWS, { keyPath: 'key' }).createIndex(
          'organizationId',
          'organizationId',
        );
      }
      if (!db.objectStoreNames.contains(FILES)) {
        db.createObjectStore(FILES, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

const keyFor = (organizationId: string, id: string) =>
  `${organizationId}:${id}`;

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function loadBatch(
  organizationId: string,
): Promise<{ receipts: BulkReceipt[]; files: Record<string, Blob> }> {
  const db = await openDb();
  const tx = db.transaction([ROWS, FILES], 'readonly');
  const rows = await new Promise<StoredRow[]>((resolve, reject) => {
    const req = tx
      .objectStore(ROWS)
      .index('organizationId')
      .getAll(organizationId);
    req.onsuccess = () => resolve(req.result as StoredRow[]);
    req.onerror = () => reject(req.error);
  });
  const files: Record<string, Blob> = {};
  await Promise.all(
    rows.map(
      (row) =>
        new Promise<void>((resolve) => {
          const req = tx.objectStore(FILES).get(row.key);
          req.onsuccess = () => {
            const stored = req.result as StoredFile | undefined;
            if (stored) files[row.receipt.id] = stored.file;
            resolve();
          };
          req.onerror = () => resolve();
        }),
    ),
  );
  const receipts = rows
    .map((row) => row.receipt)
    // A save that was cut off by a reload did not finish: let it be retried.
    .map((r) => (r.status === 'saving' ? { ...r, status: 'todo' as const } : r))
    .sort((a, b) => a.addedAt - b.addedAt);
  return { receipts, files };
}

export async function addFiles(
  organizationId: string,
  items: Array<{ receipt: BulkReceipt; file: Blob }>,
) {
  const db = await openDb();
  const tx = db.transaction([ROWS, FILES], 'readwrite');
  for (const { receipt, file } of items) {
    const key = keyFor(organizationId, receipt.id);
    tx.objectStore(ROWS).put({ key, organizationId, receipt } as StoredRow);
    tx.objectStore(FILES).put({ key, file } as StoredFile);
  }
  await done(tx);
}

export async function saveRows(
  organizationId: string,
  receipts: BulkReceipt[],
) {
  const db = await openDb();
  const tx = db.transaction(ROWS, 'readwrite');
  for (const receipt of receipts) {
    const key = keyFor(organizationId, receipt.id);
    tx.objectStore(ROWS).put({ key, organizationId, receipt } as StoredRow);
  }
  await done(tx);
}

export async function removeReceipts(organizationId: string, ids: string[]) {
  const db = await openDb();
  const tx = db.transaction([ROWS, FILES], 'readwrite');
  for (const id of ids) {
    const key = keyFor(organizationId, id);
    tx.objectStore(ROWS).delete(key);
    tx.objectStore(FILES).delete(key);
  }
  await done(tx);
}
