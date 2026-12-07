import { Schema, model } from 'mongoose';

/** Append-only audit trail: who did what, to which record, and when. */
const activitySchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', default: null },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: { type: String, required: true },
    actorRole: { type: String },
    action: { type: String, required: true }, // e.g. task.moved, material.requested
    resourceType: { type: String, required: true },
    resourceId: { type: Schema.Types.ObjectId, required: true },
    summary: { type: String, required: true },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

activitySchema.index({ orgId: 1, projectId: 1, createdAt: -1 });
activitySchema.index({ orgId: 1, createdAt: -1 });
activitySchema.index({ resourceId: 1, createdAt: -1 });

export const Activity = model('Activity', activitySchema);
