import { Schema, model, type InferSchemaType } from 'mongoose';

const progressSchema = new Schema(
  {
    percent: { type: Number, min: 0, max: 100, required: true },
    note: { type: String, trim: true, default: '' },
    submittedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    photoId: { type: Schema.Types.ObjectId, ref: 'Document' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

/** A scope of work given to a contractor on one project, at an agreed cost. */
const assignmentSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    contractorId: { type: Schema.Types.ObjectId, ref: 'Contractor', required: true },
    title: { type: String, required: true, trim: true },
    scope: { type: String, trim: true, default: '' },
    agreedCost: { type: Number, required: true, min: 0 },
    startDate: Date,
    endDate: Date,
    status: { type: String, enum: ['active', 'completed', 'cancelled'], default: 'active' },
    progress: { type: Number, min: 0, max: 100, default: 0 },
    progressUpdates: [progressSchema],
  },
  { timestamps: true },
);

assignmentSchema.index({ orgId: 1, contractorId: 1, status: 1 });
assignmentSchema.index({ orgId: 1, projectId: 1 });

export type AssignmentDoc = InferSchemaType<typeof assignmentSchema>;
export const Assignment = model('Assignment', assignmentSchema);
