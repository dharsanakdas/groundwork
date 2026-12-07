import { Schema, model, type InferSchemaType } from 'mongoose';
import { ROLES } from '../../auth/roles';

export const APPROVAL_TYPES = ['material_request', 'invoice', 'milestone'] as const;
export type ApprovalType = (typeof APPROVAL_TYPES)[number];

export interface StageRule {
  role: string;
  /** Stage only applies when the request amount is at least this much. */
  minAmount?: number;
}

/**
 * Approval chains are configurable per organization. A stage with minAmount is skipped for
 * smaller requests, e.g. material requests only need the org admin above ₹1,00,000.
 */
export const DEFAULT_APPROVAL_RULES: Record<ApprovalType, StageRule[]> = {
  material_request: [{ role: 'project_manager' }, { role: 'org_admin', minAmount: 100_000 }],
  invoice: [{ role: 'project_manager' }, { role: 'org_admin' }],
  milestone: [{ role: 'project_manager' }],
};

const stageRuleSchema = new Schema(
  {
    role: { type: String, enum: [...ROLES], required: true },
    minAmount: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const organizationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    city: { type: String, trim: true },
    currency: { type: String, default: 'INR' },
    approvalRules: {
      material_request: { type: [stageRuleSchema], default: () => DEFAULT_APPROVAL_RULES.material_request },
      invoice: { type: [stageRuleSchema], default: () => DEFAULT_APPROVAL_RULES.invoice },
      milestone: { type: [stageRuleSchema], default: () => DEFAULT_APPROVAL_RULES.milestone },
    },
  },
  { timestamps: true },
);

export type OrganizationDoc = InferSchemaType<typeof organizationSchema>;
export const Organization = model('Organization', organizationSchema);
