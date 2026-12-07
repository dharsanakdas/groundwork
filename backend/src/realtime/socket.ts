import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { requireProject } from '../auth/access';
import { verifyToken } from '../auth/jwt';
import { loadAuthUser } from '../auth/middleware';
import type { Actor } from '../auth/roles';
import { clientOrigins } from '../config/env';
import { isObjectId } from '../common/ids';
import { bindIo, rooms } from './emitter';

type Ack = (res: { ok: boolean; error?: string }) => void;

export function createSocketServer(http: HttpServer) {
  const io = new Server(http, {
    cors: { origin: clientOrigins, credentials: true },
    // A client that drops for less than two minutes gets its rooms and missed events
    // replayed on reconnect. After that it falls back to refetching (see the frontend).
    connectionStateRecovery: { maxDisconnectionDuration: 2 * 60 * 1000, skipMiddlewares: true },
  });

  io.use(async (socket, next) => {
    try {
      const { token, orgId } = socket.handshake.auth as { token?: string; orgId?: string };
      if (!token) return next(new Error('unauthorized'));
      const user = await loadAuthUser(verifyToken(token).sub);
      if (!user) return next(new Error('unauthorized'));

      const effectiveOrg = user.role === 'super_admin' ? (isObjectId(orgId) ? orgId : null) : user.orgId;
      if (!effectiveOrg) return next(new Error('no organization selected'));

      const actor: Actor = { ...user, orgId: effectiveOrg };
      socket.data.actor = actor;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const actor = socket.data.actor as Actor;
    socket.join(rooms.user(actor.id));
    if (actor.role !== 'contractor') socket.join(rooms.staff(actor.orgId));

    socket.on('project:join', async (projectId: string, ack?: Ack) => {
      try {
        // same access rule as the REST API, so a socket can't subscribe to someone else's project
        await requireProject(actor, projectId);
        // Project rooms carry every task, comment and activity on the site. Contractors only
        // see their own tasks, so they get those through their user room instead.
        if (actor.role === 'contractor') {
          ack?.({ ok: true });
          return;
        }
        await socket.join(rooms.project(projectId));
        await broadcastPresence(io, projectId);
        ack?.({ ok: true });
      } catch {
        ack?.({ ok: false, error: 'Project not found' });
      }
    });

    socket.on('project:leave', async (projectId: string) => {
      await socket.leave(rooms.project(projectId));
      await broadcastPresence(io, projectId);
    });

    socket.on('disconnecting', () => {
      const projectRooms = [...socket.rooms].filter((r) => r.startsWith('project:'));
      // rooms are left right after this event, so wait a tick before recounting
      setTimeout(() => {
        for (const room of projectRooms) void broadcastPresence(io, room.slice('project:'.length));
      }, 50);
    });
  });

  bindIo(io);
  return io;
}

async function broadcastPresence(io: Server, projectId: string) {
  const sockets = await io.in(rooms.project(projectId)).fetchSockets();
  const seen = new Map<string, { id: string; name: string; role: string }>();
  for (const s of sockets) {
    const a = s.data.actor as Actor | undefined;
    if (a && !seen.has(a.id)) seen.set(a.id, { id: a.id, name: a.name, role: a.role });
  }
  io.to(rooms.project(projectId)).emit('presence', { projectId, users: [...seen.values()] });
}

export type AppSocket = Socket;
