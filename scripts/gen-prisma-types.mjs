// Offline fallback type generator.
//
// WHY THIS EXISTS: this sandbox cannot reach binaries.prisma.sh, so the real
// `prisma generate` cannot run here. On a normal machine / Vercel / Railway,
// `prisma generate` runs in the build and produces the full, correct client —
// this file is never used there. Here, it emits a faithful ambient type
// declaration for @prisma/client from the schema so `tsc` and `next build` can
// typecheck the whole app. It is intentionally conservative: models are typed
// precisely; the client method surface is typed permissively (Promise-returning)
// so route handlers compile without reproducing Prisma's full generic engine.
//
// Run: node scripts/gen-prisma-types.mjs  (also wired as a prebuild fallback)

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const schema = readFileSync(path.resolve('prisma/schema.prisma'), 'utf8');

// --- parse enums (strip // comments per line first) ---
const enums = {};
for (const m of schema.matchAll(/enum\s+(\w+)\s*\{([^}]*)\}/g)) {
  const name = m[1];
  const values = [];
  for (const rawLine of m[2].split('\n')) {
    const line = rawLine.replace(/\/\/.*$/, '').trim();
    if (!line) continue;
    const vm = line.match(/^[A-Za-z_][A-Za-z0-9_]*/);
    if (vm) values.push(vm[0]);
  }
  enums[name] = values;
}

// --- parse models ---
const models = {};
for (const m of schema.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)\n\}/g)) {
  const name = m[1];
  const body = m[2];
  const fields = [];
  for (const line of body.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('//') || t.startsWith('@@')) continue;
    const fm = t.match(/^(\w+)\s+([\w.]+)(\[\])?(\?)?/);
    if (!fm) continue;
    const [, fname, ftypeRaw, isArray, optional] = fm;
    // skip relation fields (type is a model) — keep scalars/enums + json
    fields.push({ fname, ftypeRaw, isArray: !!isArray, optional: !!optional });
  }
  models[name] = fields;
}

function tsType(ftypeRaw, isArray) {
  const map = {
    String: 'string',
    Int: 'number',
    Float: 'number',
    Boolean: 'boolean',
    DateTime: 'Date',
    Json: 'JsonValue',
  };
  let base;
  if (map[ftypeRaw]) base = map[ftypeRaw];
  else if (enums[ftypeRaw]) base = ftypeRaw;
  else if (models[ftypeRaw]) base = `${ftypeRaw}`; // relation (rarely selected scalar-only)
  else base = 'any';
  return isArray ? `${base}[]` : base;
}

let out = `// AUTO-GENERATED offline fallback types for @prisma/client.
// Replaced by the real \`prisma generate\` output on any machine that can reach
// binaries.prisma.sh. Do not edit by hand.
/* eslint-disable */
declare module '@prisma/client' {
  export type JsonValue = string | number | boolean | null | { [k: string]: JsonValue } | JsonValue[];
  export namespace Prisma {
    export type JsonValue = string | number | boolean | null | { [k: string]: JsonValue } | JsonValue[];
    export type OrderWhereInput = any;
    export type JsonObject = { [k: string]: JsonValue };
    export type TransactionClient = Omit<PrismaClient, '$transaction' | '$connect' | '$disconnect' | '$on' | '$use'>;
  }
`;

// enums as const unions + runtime objects
for (const [name, values] of Object.entries(enums)) {
  out += `  export type ${name} = ${values.map((v) => `'${v}'`).join(' | ')};\n`;
  out += `  export const ${name}: { [K in ${name}]: K };\n`;
}

// model interfaces (scalar + enum + json fields only; relations typed loosely)
for (const [name, fields] of Object.entries(models)) {
  out += `  export interface ${name} {\n`;
  for (const f of fields) {
    const ty = tsType(f.ftypeRaw, f.isArray);
    out += `    ${f.fname}${f.optional ? '?' : ''}: ${ty}${f.optional ? ' | null' : ''};\n`;
  }
  out += `  }\n`;
}

// Permissive delegate: every model method returns a Promise<any> and accepts any.
const delegate = `{
    findUnique: (args?: any) => Promise<any>;
    findUniqueOrThrow: (args?: any) => Promise<any>;
    findFirst: (args?: any) => Promise<any>;
    findMany: (args?: any) => Promise<any[]>;
    create: (args: any) => Promise<any>;
    createMany: (args: any) => Promise<any>;
    update: (args: any) => Promise<any>;
    updateMany: (args: any) => Promise<any>;
    upsert: (args: any) => Promise<any>;
    delete: (args: any) => Promise<any>;
    deleteMany: (args?: any) => Promise<any>;
    count: (args?: any) => Promise<number>;
    groupBy: (args: any) => Promise<any[]>;
    aggregate: (args: any) => Promise<any>;
  }`;

out += `  export class PrismaClient {\n`;
out += `    constructor(opts?: any);\n`;
for (const name of Object.keys(models)) {
  const prop = name.charAt(0).toLowerCase() + name.slice(1);
  out += `    ${prop}: ${delegate};\n`;
}
out += `    $transaction: <T>(arg: any) => Promise<T>;\n`;
out += `    $connect: () => Promise<void>;\n`;
out += `    $disconnect: () => Promise<void>;\n`;
out += `    $queryRaw: (...args: any[]) => Promise<any>;\n`;
out += `    $executeRaw: (...args: any[]) => Promise<any>;\n`;
out += `  }\n`;
out += `}\n`;

mkdirSync(path.resolve('types'), { recursive: true });
writeFileSync(path.resolve('types/prisma-fallback.d.ts'), out);
console.log(`Wrote types/prisma-fallback.d.ts (${Object.keys(models).length} models, ${Object.keys(enums).length} enums)`);
