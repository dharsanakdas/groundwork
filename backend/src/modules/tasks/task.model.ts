import { Schema, model, type InferSchemaType } from 'mongoose';

export const TASK_STATUSES = ['todo', 'in_progress', 'review', 'done'] as const;
export const TASK_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
export const RECURRENCE = ['none', 'daily', 'weekly', 'monthly'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

const taskSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    phaseId: { type: Schema.Types.ObjectId },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: '' },
    status: { type: String, enum: [...TASK_STATUSES], default: 'todo' },
    priority: { type: String, enum: [...TASK_PRIORITIES], default: 'medium' },
    assigneeId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    dueDate: Date,
    dependsOn: [{ type: Schema.Types.ObjectId, ref: 'Task' }],
    // position inside a board column; fractional so a move only rewrites one document
    order: { type: Number, default: 0 },
    recurrence: { type: String, enum: [...RECURRENCE], default: 'none' },
    completedAt: { type: Date, default: null },
    reminderSentAt: { type: Date, default: null },
    // bumped on every write; clients send the version they edited (optimistic concurrency)
    version: { type: Number, default: 1 },
  },
  { timestamps: true },
);

taskSchema.index({ orgId: 1, projectId: 1, status: 1, order: 1 });
taskSchema.index({ orgId: 1, assigneeId: 1, status: 1 });
taskSchema.index({ orgId: 1, status: 1, dueDate: 1 });
taskSchema.index({ dependsOn: 1 });

export type TaskDoc = InferSchemaType<typeof taskSchema>;
export const Task = model('Task', taskSchema);
