import { Schema, model, type InferSchemaType } from 'mongoose';

// open -> submitted (approval opened) -> approved | rejected (can be resubmitted)
export const MILESTONE_STATUSES = ['open', 'submitted', 'approved', 'rejected'] as const;

const milestoneSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    phaseId: { type: Schema.Types.ObjectId },
    title: { type: String, required: true, trim: true },
    dueDate: { type: Date, required: true },
    status: { type: String, enum: [...MILESTONE_STATUSES], default: 'open' },
    approvalId: { type: Schema.Types.ObjectId, ref: 'Approval' },
    completedAt: Date,
    lateNotifiedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

milestoneSchema.index({ orgId: 1, projectId: 1, dueDate: 1 });
milestoneSchema.index({ orgId: 1, status: 1, dueDate: 1 });

export type MilestoneDoc = InferSchemaType<typeof milestoneSchema>;
export const Milestone = model('Milestone', milestoneSchema);
