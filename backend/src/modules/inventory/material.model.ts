import { Schema, model, type InferSchemaType } from 'mongoose';

export const MATERIAL_CATEGORIES = [
  'cement',
  'steel',
  'aggregate',
  'bricks',
  'timber',
  'electrical',
  'plumbing',
  'finishing',
  'safety',
] as const;

/**
 * Invariant: 0 <= reserved <= quantity. Every write that touches these two fields is a single
 * conditional update, so the check and the change happen atomically inside MongoDB.
 * available = quantity - reserved
 */
const materialSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    sku: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, enum: [...MATERIAL_CATEGORIES], required: true },
    unit: { type: String, required: true, trim: true },
    unitCost: { type: Number, required: true, min: 0 },
    quantity: { type: Number, default: 0, min: 0 },
    reserved: { type: Number, default: 0, min: 0 },
    reorderLevel: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

materialSchema.index({ orgId: 1, sku: 1 }, { unique: true });
materialSchema.index({ orgId: 1, category: 1, name: 1 });
materialSchema.index({ orgId: 1, name: 1 });

export type MaterialDoc = InferSchemaType<typeof materialSchema>;
export const Material = model('Material', materialSchema);

export const withAvailable = <T extends { quantity: number; reserved: number }>(m: T) => ({
  ...m,
  available: m.quantity - m.reserved,
});
