import { Schema, model, type InferSchemaType } from 'mongoose';

export const TRADES = [
  'civil',
  'electrical',
  'plumbing',
  'hvac',
  'steel',
  'carpentry',
  'painting',
  'masonry',
  'landscaping',
] as const;

const contractorSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    companyName: { type: String, required: true, trim: true },
    contactName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    trade: { type: String, enum: [...TRADES], required: true },
    licenseNo: { type: String, trim: true },
    rating: { type: Number, min: 0, max: 5, default: 0 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

contractorSchema.index({ orgId: 1, companyName: 1 });
contractorSchema.index({ orgId: 1, trade: 1, status: 1 });

export type ContractorDoc = InferSchemaType<typeof contractorSchema>;
export const Contractor = model('Contractor', contractorSchema);
