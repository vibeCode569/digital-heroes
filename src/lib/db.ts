// Prisma client singleton, lazily constructed.
//
// The client is created on first property access, not at import time. This
// keeps `next build`'s page-data collection from instantiating the engine for
// routes that are statically analysed but not executed, and it means a missing
// generated client only errors when a query actually runs — not at import.
import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function create(): PrismaClient {
  return new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });
}

function getClient(): PrismaClient {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = create();
  }
  return globalForPrisma.prisma;
}

// Proxy defers construction until the first real access (e.g. db.user.*).
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop: string | symbol) {
    const client = getClient() as unknown as Record<string | symbol, unknown>;
    const value = client[prop];
    return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(client) : value;
  },
});
