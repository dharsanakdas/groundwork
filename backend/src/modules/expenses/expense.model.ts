import { Schema, model, type InferSchemaType } from 'mongoose';

export const EXPENSE_CATEGORIES = ['material', 'contractor', 'labour', 'equipment', 'permits', 'other'] as const;

const expenseSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    category: { type: String, enum: [...EXPENSE_CATEGORIES], required: true },
    amount: { type: Number, required: true, min: 0 },
    description: { type: String, trim: true, default: '' },
    incurredOn: { type: Date, default: Date.now },
    // where the expense came from, so it can be traced back to an invoice or a material issue
    sourceType: { type: String, enum: ['manual', 'invoice', 'material_request'], default: 'manual' },
    sourceId: { type: Schema.Types.ObjectId },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

expenseSchema.index({ orgId: 1, projectId: 1, incurredOn: -1 });
expenseSchema.index({ orgId: 1, category: 1, incurredOn: -1 });

export type ExpenseDoc = InferSchemaType<typeof expenseSchema>;
export const Expense = model('Expense', expenseSchema);
