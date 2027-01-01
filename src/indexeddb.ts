import { isBrowser } from './env.js';
import { suspendable } from './suspendable.js';

export type IndexedDBUpgrade = (db: IDBDatabase, event: IDBVersionChangeEvent) => void;

export interface ManagedIndexedDB {
  readonly name: string;
  open: () => Promise<IDBDatabase>;
  close: () => void;
}

function createStub(name: string): ManagedIndexedDB {
  return {
    name,
    open: () => Promise.reject(new Error('IndexedDB is not available')),
    close: () => undefined,
  };
}

export function managedIndexedDB(
  name: string,
  version?: number,
  upgrade?: IndexedDBUpgrade,
): ManagedIndexedDB {
  if (!isBrowser() || typeof indexedDB === 'undefined') {
    return createStub(name);
  }

  let db: IDBDatabase | null = null;
  let opening: Promise<IDBDatabase> | null = null;
  let closedByUser = false;
  let openVersion = version;

  function closeConnection(): void {
    if (db) {
      db.close();
      db = null;
    }
  }

  function openDatabase(): Promise<IDBDatabase> {
    if (closedByUser) {
      return Promise.reject(new DOMException('IndexedDB manager is closed', 'InvalidStateError'));
    }
    if (db) {
      return Promise.resolve(db);
    }
    if (opening) {
      return opening;
    }

    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request =
        openVersion === undefined ? indexedDB.open(name) : indexedDB.open(name, openVersion);

      request.onupgradeneeded = (event) => {
        const upgraded = request.result;
        upgrade?.(upgraded, event);
      };

      request.onsuccess = () => {
        const opened = request.result;
        opened.onversionchange = () => {
          opened.close();
          if (db === opened) {
            db = null;
          }
          openVersion = undefined;
        };
        opened.onclose = () => {
          if (db === opened) {
            db = null;
          }
        };
        db = opened;
        opening = null;
        resolve(opened);
      };

      request.onerror = () => {
        opening = null;
        reject(request.error ?? new Error('Failed to open IndexedDB'));
      };

      request.onblocked = () => {
        // Keep waiting; the blocker should close on versionchange.
      };
    });

    return opening;
  }

  suspendable(
    {
      suspend() {
        closeConnection();
      },
      resume() {
        // Re-open lazily on the next open() call.
      },
    },
    {
      kind: 'indexeddb',
      id: name,
      isOpen: () => db !== null,
    },
  );

  return {
    name,
    open: openDatabase,
    close() {
      closedByUser = true;
      closeConnection();
    },
  };
}
