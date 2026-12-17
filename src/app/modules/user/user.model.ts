import { model, Schema } from 'mongoose';
import { ROLES } from '../../utils/constants';
import type { IUser } from './user.interface';

// BetterAuth owns this collection ('user'); these are its fields plus our additionalFields.
const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    image: String,
    emailVerified: { type: Boolean, default: false },
    role: { type: String, enum: ROLES, default: 'user' },
    phone: String,
    district: String,
    address: String,
    farmName: String,
    isVerified: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'user' },
);

export const User = model<IUser>('User', userSchema);
