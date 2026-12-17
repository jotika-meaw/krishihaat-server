import { model, Schema } from 'mongoose';
import { CROP_CATEGORIES } from '../../utils/constants';
import type { ICrop } from './crop.interface';

const cropSchema = new Schema<ICrop>(
  {
    name: { type: String, required: true, unique: true, trim: true },
    category: { type: String, enum: CROP_CATEGORIES, required: true },
    image: { type: String, required: true },
    season: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const Crop = model<ICrop>('Crop', cropSchema);
