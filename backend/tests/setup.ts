import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll } from 'vitest';
import '../src/app'; // registers all models

let replSet: MongoMemoryReplSet | undefined;

beforeAll(async () => {
  // a one-node replica set, because the inventory and approval code uses transactions
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri());
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
});

afterEach(async () => {
  const db = mongoose.connection.db;
  if (!db) return;
  const collections = await db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
});

afterAll(async () => {
  // files share one process (singleFork) and mongoose is a singleton, so drop the
  // compiled models before the next file imports the model modules again
  for (const name of mongoose.modelNames()) mongoose.deleteModel(name);
  await mongoose.disconnect();
  await replSet?.stop();
});
