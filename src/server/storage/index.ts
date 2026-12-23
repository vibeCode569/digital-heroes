// Pluggable storage (PRD §07 "store output files securely", §M secure file
// access). Default driver = local filesystem. S3/Supabase-Storage (./s3.ts) is the
// production driver, selected by STORAGE_DRIVER=s3. Files are addressed by key; the
// API layer gates access by auth + ownership, never by guessable URL.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { S3Storage } from './s3';

export interface StorageDriver {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
  delete(key: string): Promise<void>;
}

class LocalStorage implements StorageDriver {
  constructor(private root: string) {}

  private resolve(key: string): string {
    const safe = path.normalize(key).replace(/^(\.\.(\/|\\|$))+/, '');
    const full = path.join(this.root, safe);
    if (!full.startsWith(path.resolve(this.root))) {
      throw new Error('Path traversal blocked');
    }
    return full;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, data);
  }
  async get(key: string): Promise<Buffer> {
    return fs.readFile(this.resolve(key));
  }
  async exists(key: string): Promise<boolean> {
    try {
      await fs.access(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }
  async delete(key: string): Promise<void> {
    try {
      await fs.unlink(this.resolve(key));
    } catch {
      /* ignore missing */
    }
  }
}

let singleton: StorageDriver | null = null;

export function storage(): StorageDriver {
  if (singleton) return singleton;
  const driver = process.env.STORAGE_DRIVER ?? 'local';
  if (driver === 'local') {
    const dir = process.env.STORAGE_LOCAL_DIR ?? 'storage';
    singleton = new LocalStorage(path.resolve(process.cwd(), dir));
  } else if (driver === 's3') {
    // Required on Vercel: its filesystem is ephemeral, so "local" loses files.
    const bucket = process.env.S3_BUCKET;
    if (!bucket) throw new Error('S3_BUCKET is required when STORAGE_DRIVER=s3.');
    singleton = new S3Storage(bucket);
  } else {
    throw new Error(`Unknown STORAGE_DRIVER "${driver}". Use "local" or "s3".`);
  }
  return singleton;
}
