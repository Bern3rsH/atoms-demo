import { FileStorageAdapter } from "./file-adapter";
import { PostgresStorageAdapter } from "./postgres-adapter";
import type { StorageAdapter } from "./types";

let cachedAdapter: StorageAdapter | null = null;

export function getStorage(): StorageAdapter {
  if (cachedAdapter) return cachedAdapter;
  const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (dbUrl && dbUrl.trim().length > 0) {
    cachedAdapter = new PostgresStorageAdapter(dbUrl.trim());
  } else {
    cachedAdapter = new FileStorageAdapter();
  }
  return cachedAdapter;
}

export function getStorageMode(): "postgres" | "local-file" {
  return getStorage().mode;
}
