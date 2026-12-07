import { Schema, model, type InferSchemaType } from 'mongoose';
import { ROLES } from '../../auth/roles';
import { APPROVAL_TYPES } from '../organizations/organization.model';

const stageSchema = new Schema(
  {
    role: { type: String, enum: [...ROLES], required: true },
    // waiting = an earlier stage is still open
    status: { type: String, enum: ['waiting', 'pending', 'approved', 'rejected'], default: 'waiting' },
    reviewerId: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewerName: String,
    comment: String,
    decidedAt: Date,
  },
  { _id: false },
);

const historySchema = new Schema(
  {
    action: { type: String, enum: ['submitted', 'approved', 'rejected', 'cancelled'], required: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    actorName: String,
    role: String,
    stage: Number,
    comment: String,
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

/**
 * One generic workflow record per thing that needs sign-off. The resource itself
 * (material request, invoice, milestone) keeps its own status; side effects are applied
 * in the same transaction as the final decision (see approvals/effects.ts).
 */
const approvalSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    type: { type: String, enum: [...APPROVAL_TYPES], required: true },
    resourceId: { type: Schema.Types.ObjectId, required: true },
    title: { type: String, required: true },
    amount: { type: Number, default: 0 },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    stages: { type: [stageSchema], required: true },
    currentStage: { type: Number, default: 0 },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending' },
    history: [historySchema],
    closedAt: Date,
  },
  { timestamps: true },
);

approvalSchema.index({ orgId: 1, status: 1, type: 1, createdAt: -1 });
approvalSchema.index({ orgId: 1, projectId: 1, status: 1 });
approvalSchema.index({ resourceId: 1 });

export type ApprovalDoc = InferSchemaType<typeof approvalSchema>;
export const Approval = model('Approval', approvalSchema);
