import http from 'node:http';
import { createApp } from './app';
import { env } from './config/env';
import { connectDb, disconnectDb } from './config/db';
import { startDeadlineReminders } from './jobs/deadline-reminders';
import { createSocketServer } from './realtime/socket';

async function main() {
  await connectDb();

  const app = createApp();
  const server = http.createServer(app);
  const io = createSocketServer(server);
  const stopReminders = startDeadlineReminders();

  server.listen(env.PORT, () => {
    console.log(`[api] listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[api] ${signal} received, shutting down`);
    stopReminders();
    io.close();
    server.close();
    await disconnectDb();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[api] failed to start', err);
  process.exit(1);
});
