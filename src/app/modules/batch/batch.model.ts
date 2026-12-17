import { model, Schema } from 'mongoose';
import { BATCH_STATUS, CROP_CATEGORIES } from '../../utils/constants';
import type { IBatch } from './batch.interface';

const batchSchema = new Schema<IBatch>(
  {
    cropId: { type: Schema.Types.ObjectId, ref: 'Crop', required: true },
    cropName: { type: String, required: true },
    category: { type: String, enum: CROP_CATEGORIES, required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    image: { type: String, required: true },
    district: { type: String, required: true },
    harvestDate: { type: Date, required: true },
    totalKg: { type: Number, required: true, min: 1 },
    availableKg: { type: Number, required: true, min: 0 },
    pricePerKg: { type: Number, required: true, min: 1 },
    minOrderKg: { type: Number, required: true, min: 1 },
    deliveryCharge: { type: Number, required: true, min: 0 },
    status: { type: String, enum: BATCH_STATUS, default: 'open' },
    operatorName: { type: String, required: true },
    operatorEmail: { type: String, required: true, lowercase: true },
    farmName: { type: String, required: true },
  },
  { timestamps: true },
);

batchSchema.index({ status: 1, harvestDate: 1 });
batchSchema.index({ operatorEmail: 1 });
batchSchema.index({ category: 1, district: 1 });

export const Batch = model<IBatch>('Batch', batchSchema);
