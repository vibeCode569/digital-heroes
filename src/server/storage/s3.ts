// S3-compatible StorageDriver (AWS S3, Supabase Storage S3 endpoint, R2, MinIO).
// Selected by STORAGE_DRIVER=s3. Required env: S3_BUCKET, S3_ACCESS_KEY_ID,
// S3_SECRET_ACCESS_KEY; optional S3_ENDPOINT (set for Supabase/R2/MinIO) and
// S3_REGION (default "us-east-1").
//
// The AWS SDK is imported lazily so a build/run with STORAGE_DRIVER=local never
// loads it.

import type { StorageDriver } from './index';

type S3Module = typeof import('@aws-sdk/client-s3');

export class S3Storage implements StorageDriver {
  private client: InstanceType<S3Module['S3Client']> | null = null;
  private sdk: S3Module | null = null;

  constructor(private bucket: string) {}

  private async init() {
    if (this.client && this.sdk) return { client: this.client, sdk: this.sdk };
    const sdk = await import('@aws-sdk/client-s3');
    const accessKeyId = process.env.S3_ACCESS_KEY_ID;
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
    if (!accessKeyId || !secretAccessKey) {
      throw new Error('S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are required when STORAGE_DRIVER=s3.');
    }
    const endpoint = process.env.S3_ENDPOINT || undefined;
    this.sdk = sdk;
    this.client = new sdk.S3Client({
      region: process.env.S3_REGION || 'us-east-1',
      endpoint,
      forcePathStyle: !!endpoint, // required by Supabase / MinIO style endpoints
      credentials: { accessKeyId, secretAccessKey },
    });
    return { client: this.client, sdk };
  }

  /** Keys are used verbatim, but reject traversal-style keys defensively. */
  private safeKey(key: string): string {
    if (key.split('/').some((p) => p === '..')) throw new Error('Path traversal blocked');
    return key.replace(/^\/+/, '');
  }

  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    const { client, sdk } = await this.init();
    await client.send(new sdk.PutObjectCommand({ Bucket: this.bucket, Key: this.safeKey(key), Body: data, ContentType: contentType }));
  }

  async get(key: string): Promise<Buffer> {
    const { client, sdk } = await this.init();
    const res = await client.send(new sdk.GetObjectCommand({ Bucket: this.bucket, Key: this.safeKey(key) }));
    if (!res.Body) throw new Error(`Object not found: ${key}`);
    return Buffer.from(await res.Body.transformToByteArray());
  }

  async exists(key: string): Promise<boolean> {
    const { client, sdk } = await this.init();
    try {
      await client.send(new sdk.HeadObjectCommand({ Bucket: this.bucket, Key: this.safeKey(key) }));
      return true;
    } catch (e) {
      const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404 || (e as { name?: string }).name === 'NotFound') return false;
      throw e;
    }
  }

  async delete(key: string): Promise<void> {
    const { client, sdk } = await this.init();
    await client.send(new sdk.DeleteObjectCommand({ Bucket: this.bucket, Key: this.safeKey(key) }));
  }
}
