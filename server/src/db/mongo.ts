import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

function findLocalMongodBinary(): string | undefined {
  const candidates = [
    'C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\7.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\6.0\\bin\\mongod.exe'
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

export interface MongoConnectionHandle {
  uri: string;
  stop: () => Promise<void>;
}

export async function connectMongoDatabase(options: {
  mongodbUri?: string;
  dataDir?: string;
  inMemory?: boolean;
}): Promise<MongoConnectionHandle> {
  if (options.mongodbUri && options.mongodbUri.trim().length > 0) {
    const uri = options.mongodbUri.trim();
    const connectOpts = { serverSelectionTimeoutMS: 10000 };
    try {
      await mongoose.connect(uri, connectOpts);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (uri.startsWith('mongodb+srv://') && (msg.includes('querySrv') || msg.includes('ECONNREFUSED'))) {
        // Fallback to public DNS resolvers when local Windows/ISP DNS refuses SRV lookups
        dns.setServers(['8.8.8.8', '1.1.1.1']);
        await mongoose.connect(uri, connectOpts);
      } else {
        console.error(
          '\n[DB] MongoDB Atlas connection rejected! Please check Network Access in Atlas and whitelist 0.0.0.0/0 (Allow Access from Anywhere).\n'
        );
        throw err;
      }
    }
    console.log('[DB] Connected to configured MongoDB URI');
    return {
      uri,
      stop: async () => {
        await mongoose.disconnect();
      }
    };
  }

  // Try connecting to already-running local MongoDB if not inMemory test mode
  if (!options.inMemory) {
    try {
      const localUri = 'mongodb://127.0.0.1:27017/coaching_app';
      await mongoose.connect(localUri, { serverSelectionTimeoutMS: 1500 });
      console.log('[DB] Connected to local MongoDB at 127.0.0.1:27017/coaching_app');
      return {
        uri: localUri,
        stop: async () => {
          await mongoose.disconnect();
        }
      };
    } catch {
      // Local service not running -> boot embedded MongoDB using installed mongod.exe or memory server
    }
  }

  const systemBinary = findLocalMongodBinary();
  const usePersistent = !options.inMemory && Boolean(options.dataDir);
  if (usePersistent && options.dataDir) {
    fs.mkdirSync(path.resolve(options.dataDir), { recursive: true });
  }

  const memServer = await MongoMemoryServer.create({
    ...(systemBinary ? { binary: { systemBinary } } : {}),
    instance: {
      dbName: 'coaching_app',
      ...(usePersistent && options.dataDir
        ? { dbPath: path.resolve(options.dataDir), storageEngine: 'wiredTiger' }
        : {})
    }
  });

  const uri = memServer.getUri('coaching_app');
  await mongoose.connect(uri);
  console.log(
    usePersistent
      ? `[DB] Local MongoDB ready (${options.dataDir})`
      : '[DB] In-memory MongoDB ready (test mode)'
  );

  return {
    uri,
    stop: async () => {
      await mongoose.disconnect();
      await memServer.stop();
    }
  };
}
