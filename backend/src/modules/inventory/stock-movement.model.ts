import { Schema, model } from 'mongoose';

// receipt/adjustment change quantity, reservation/release change reserved,
// consumption takes from both (stock leaves the yard against a reservation).
export const MOVEMENT_TYPES = ['receipt', 'adjustment', 'reservation', 'release', 'consumption'] as const;

const movementSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    materialId: { type: Schema.Types.ObjectId, ref: 'Material', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project' },
    requestId: { type: Schema.Types.ObjectId, ref: 'MaterialRequest' },
    type: { type: String, enum: [...MOVEMENT_TYPES], required: true },
    quantity: { type: Number, required: true },
    // snapshot after the movement, makes the ledger easy to audit
    quantityAfter: Number,
    reservedAfter: Number,
    reason: { type: String, trim: true, default: '' },
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

movementSchema.index({ orgId: 1, materialId: 1, createdAt: -1 });

export const StockMovement = model('StockMovement', movementSchema);
