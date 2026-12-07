import { emitToUser } from '../../realtime/emitter';
import { User } from '../users/user.model';
import { Notification } from './notification.model';

type NotificationType = 'assignment' | 'deadline' | 'approval' | 'comment' | 'project' | 'inventory';

interface NotifyInput {
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  /** usually the actor; nobody needs a notification about their own action */
  exclude?: string;
}

export async function notify(orgId: string, userIds: unknown[], input: NotifyInput) {
  const recipients = [...new Set(userIds.filter(Boolean).map(String))].filter((id) => id !== input.exclude);
  if (recipients.length === 0) return;

  const docs = await Notification.insertMany(
    recipients.map((userId) => ({
      orgId,
      userId,
      type: input.type,
      title: input.title,
      body: input.body ?? '',
      link: input.link ?? '',
    })),
  );
  for (const doc of docs) emitToUser(doc.userId, 'notification:new', doc.toObject());
}

export async function notifyRole(orgId: string, role: string, input: NotifyInput) {
  const users = await User.find({ orgId, role, active: true }).select('_id').lean();
  await notify(
    orgId,
    users.map((u) => u._id),
    input,
  );
}
