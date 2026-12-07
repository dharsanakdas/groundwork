import { Schema, model, type InferSchemaType } from 'mongoose';

export const INVOICE_STATUSES = ['pending', 'approved', 'rejected', 'paid'] as const;

const invoiceSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    contractorId: { type: Schema.Types.ObjectId, ref: 'Contractor', required: true },
    assignmentId: { type: Schema.Types.ObjectId, ref: 'Assignment', required: true },
    number: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 1 },
    description: { type: String, trim: true, default: '' },
    status: { type: String, enum: [...INVOICE_STATUSES], default: 'pending' },
    approvalId: { type: Schema.Types.ObjectId, ref: 'Approval' },
    documentId: { type: Schema.Types.ObjectId, ref: 'Document' },
    submittedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: Date,
    paidAt: Date,
  },
  { timestamps: true },
);

invoiceSchema.index({ orgId: 1, contractorId: 1, number: 1 }, { unique: true });
invoiceSchema.index({ orgId: 1, projectId: 1, status: 1 });
invoiceSchema.index({ assignmentId: 1, status: 1 });

export type InvoiceDoc = InferSchemaType<typeof invoiceSchema>;
export const Invoice = model('Invoice', invoiceSchema);
