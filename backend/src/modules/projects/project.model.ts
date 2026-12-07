import { Schema, model, type InferSchemaType } from 'mongoose';

export const PROJECT_STATUSES = ['planning', 'active', 'on_hold', 'completed', 'cancelled'] as const;
export const PHASE_STATUSES = ['not_started', 'in_progress', 'completed'] as const;

const phaseSchema = new Schema({
  name: { type: String, required: true, trim: true },
  order: { type: Number, default: 0 },
  startDate: Date,
  endDate: Date,
  status: { type: String, enum: [...PHASE_STATUSES], default: 'not_started' },
});

const projectSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: '' },
    location: {
      address: { type: String, trim: true },
      city: { type: String, trim: true },
    },
    budget: { type: Number, required: true, min: 0 },
    startDate: { type: Date, required: true },
    expectedEndDate: { type: Date, required: true },
    status: { type: String, enum: [...PROJECT_STATUSES], default: 'planning' },
    managerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    team: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    phases: [phaseSchema],
  },
  { timestamps: true },
);

projectSchema.index({ orgId: 1, code: 1 }, { unique: true });
projectSchema.index({ orgId: 1, status: 1, createdAt: -1 });
projectSchema.index({ orgId: 1, managerId: 1 });
projectSchema.index({ orgId: 1, team: 1 });

export type ProjectDoc = InferSchemaType<typeof projectSchema>;
export const Project = model('Project', projectSchema);
