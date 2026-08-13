import { Injectable } from '@angular/core';
import { DBSchema, IDBPDatabase, openDB } from 'idb';
import { StoreName, SyncConflict, SyncQueueItem } from '../models/domain.models';

type Persisted = { id: string; updatedAt: string; [key: string]: unknown };
interface HelenDb extends DBSchema {
  classes: { key: string; value: Persisted };
  terms: { key: string; value: Persisted };
  students: { key: string; value: Persisted };
  enrollments: { key: string; value: Persisted };
  sessions: { key: string; value: Persisted };
  attendance: { key: string; value: Persisted };
  homeworkTasks: { key: string; value: Persisted };
  homeworkStatus: { key: string; value: Persisted };
  assessments: { key: string; value: Persisted };
  assessmentResults: { key: string; value: Persisted };
  notes: { key: string; value: Persisted };
  syncQueue: { key: string; value: SyncQueueItem };
  conflicts: { key: string; value: SyncConflict };
  settings: { key: string; value: { id: string; value: unknown; updatedAt: string } };
}

@Injectable({ providedIn: 'root' })
export class LocalDatabaseService {
  private database?: Promise<IDBPDatabase<HelenDb>>;
  private db(): Promise<IDBPDatabase<HelenDb>> {
    return (this.database ??= openDB<HelenDb>('helen-class-tracker', 1, {
      upgrade(db) {
        const names = [
          'classes',
          'terms',
          'students',
          'enrollments',
          'sessions',
          'attendance',
          'homeworkTasks',
          'homeworkStatus',
          'assessments',
          'assessmentResults',
          'notes',
          'syncQueue',
          'conflicts',
          'settings',
        ] as const;
        names.forEach((name) => {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
        });
      },
    }));
  }

  async getAll<T>(store: StoreName): Promise<T[]> {
    return (await this.db()).getAll(store) as Promise<T[]>;
  }
  async get<T>(store: StoreName, id: string): Promise<T | undefined> {
    return (await this.db()).get(store, id) as Promise<T | undefined>;
  }
  async put<T extends Persisted>(store: StoreName, value: T, queue = true): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(queue ? [store, 'syncQueue'] : [store], 'readwrite');
    await tx.objectStore(store).put(value);
    if (queue) {
      const now = new Date().toISOString();
      const item: SyncQueueItem = {
        id: `${store}:${value.id}`,
        entityType: store,
        entityId: value.id,
        operation: 'UPSERT',
        attempts: 0,
        createdAt: now,
        updatedAt: now,
      };
      await tx.objectStore('syncQueue').put(item);
    }
    await tx.done;
  }
  async putMany<T extends Persisted>(store: StoreName, values: T[], queue = true): Promise<void> {
    for (const value of values) await this.put(store, value, queue);
  }
  async pendingSync(): Promise<SyncQueueItem[]> {
    return (await this.db()).getAll('syncQueue');
  }
  async removeQueueItem(id: string): Promise<void> {
    await (await this.db()).delete('syncQueue', id);
  }
  async deleteMany(store: StoreName, ids: string[]): Promise<void> {
    const db = await this.db();
    const tx = db.transaction([store, 'syncQueue'], 'readwrite');
    const timestamp = new Date().toISOString();
    for (const id of ids) {
      await tx.objectStore(store).delete(id);
      await tx.objectStore('syncQueue').put({ id: `${store}:${id}`, entityType: store, entityId: id, operation: 'DELETE', attempts: 0, createdAt: timestamp, updatedAt: timestamp });
    }
    await tx.done;
  }
  async removeQueueItemIfUnchanged(id: string, updatedAt: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction('syncQueue', 'readwrite');
    const current = await tx.store.get(id);
    if (current?.updatedAt === updatedAt) await tx.store.delete(id);
    await tx.done;
  }
  async getSetting<T>(id: string): Promise<T | undefined> {
    const setting = await (await this.db()).get('settings', id);
    return setting?.value as T | undefined;
  }
  async putSetting(id: string, value: unknown): Promise<void> {
    await (await this.db()).put('settings', { id, value, updatedAt: new Date().toISOString() });
  }
  async removeSetting(id: string): Promise<void> {
    await (await this.db()).delete('settings', id);
  }
  async clearAll(): Promise<void> {
    const db = await this.db();
    const stores = Array.from(db.objectStoreNames);
    const tx = db.transaction(stores, 'readwrite');
    await Promise.all(stores.map((name) => tx.objectStore(name).clear()));
    await tx.done;
  }
}
