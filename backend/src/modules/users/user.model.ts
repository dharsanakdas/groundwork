import { Schema, model, type InferSchemaType } from 'mongoose';
import { ROLES } from '../../auth/roles';

const userSchema = new Schema(
  {
    // null only for super admins, who sit above all organizations
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: [...ROLES], required: true },
    title: { type: String, trim: true },
    phone: { type: String, trim: true },
    active: { type: Boolean, default: true },
    // set for contractor logins, links the user to the company profile
    contractorId: { type: Schema.Types.ObjectId, ref: 'Contractor', default: null },
    lastLoginAt: Date,
  },
  { timestamps: true },
);

userSchema.index({ orgId: 1, role: 1, name: 1 });

export type UserDoc = InferSchemaType<typeof userSchema>;
export const User = model('User', userSchema);
