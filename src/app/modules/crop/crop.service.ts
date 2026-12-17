import { AppError } from '../../utils/AppError';
import { Batch } from '../batch/batch.model';
import type { ICrop } from './crop.interface';
import { Crop } from './crop.model';

type CreateCropData = Omit<ICrop, 'createdAt' | 'updatedAt' | 'isActive'> & { isActive?: boolean };
type UpdateCropData = Partial<CreateCropData>;

/** Drops keys set to undefined so a partial update never overwrites a field with nothing. */
const compact = (data: UpdateCropData): Partial<CreateCropData> =>
  Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)) as Partial<CreateCropData>;

/** All crops sorted by name; `?active=true` returns only crops usable for new batches. */
export async function getAllCrops(query: { active?: unknown }) {
  const filter = query.active === 'true' ? { isActive: true } : {};
  return Crop.find(filter).sort({ name: 1 }).lean();
}

export async function getCropById(id: string) {
  const crop = await Crop.findById(id).lean();
  if (!crop) throw new AppError(404, 'Crop not found');
  return crop;
}

export const createCrop = async (data: CreateCropData) => Crop.create(data);

export const updateCrop = async (id: string, data: UpdateCropData) => {
  const update = compact(data);
  if (Object.keys(update).length === 0) return getCropById(id);
  const crop = await Crop.findByIdAndUpdate(id, { $set: update }, { new: true, runValidators: true }).lean();
  if (!crop) throw new AppError(404, 'Crop not found');
  return crop;
};

export const deleteCrop = async (id: string) => {
  const crop = await Crop.findById(id).lean();
  if (!crop) throw new AppError(404, 'Crop not found');
  const count = await Batch.countDocuments({ cropId: crop._id });
  if (count > 0) {
    throw new AppError(400, `This crop is used by ${count} batch(es). Make it inactive instead.`);
  }
  await Crop.findByIdAndDelete(id);
};
