import { Schema, model, type InferSchemaType } from 'mongoose';

export const DOCUMENT_CATEGORIES = ['blueprint', 'invoice', 'photo', 'contract', 'report', 'other'] as const;

const documentSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    taskId: { type: Schema.Types.ObjectId, ref: 'Task', default: null },
    category: { type: String, enum: [...DOCUMENT_CATEGORIES], required: true },
    title: { type: String, required: true, trim: true },
    originalName: { type: String, required: true },
    storedName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    // contractors only see documents explicitly shared with them (plus their own uploads)
    sharedWithContractors: { type: Boolean, default: false },
  },
  { timestamps: true },
);

documentSchema.index({ orgId: 1, projectId: 1, category: 1, createdAt: -1 });
documentSchema.index({ taskId: 1 });

export type DocumentDoc = InferSchemaType<typeof documentSchema>;
export const ProjectDocument = model('Document', documentSchema);
