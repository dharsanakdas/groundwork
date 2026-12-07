import type { Server } from 'socket.io';

/**
 * Services publish through these helpers instead of importing the socket server,
 * so they stay usable from tests and the seeder where no server is running.
 */
let io: Server | null = null;

export function bindIo(server: Server | null) {
  io = server;
}

export const rooms = {
  project: (id: string) => `project:${id}`,
  user: (id: string) => `user:${id}`,
  // everyone in the org except contractors; used for inventory and approval queues
  staff: (orgId: string) => `org:${orgId}:staff`,
};

export function emitToProject(projectId: unknown, event: string, payload: unknown) {
  io?.to(rooms.project(String(projectId))).emit(event, payload);
}

export function emitToUser(userId: unknown, event: string, payload: unknown) {
  io?.to(rooms.user(String(userId))).emit(event, payload);
}

export function emitToStaff(orgId: unknown, event: string, payload: unknown) {
  io?.to(rooms.staff(String(orgId))).emit(event, payload);
}
