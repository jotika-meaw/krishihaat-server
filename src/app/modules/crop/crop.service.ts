import { AppError, notImplemented } from '../../utils/AppError';
import { Crop } from './crop.model';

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

export const createCrop = async (_data: unknown) => { throw notImplemented(); };
export const updateCrop = async (_id: string, _data: unknown) => { throw notImplemented(); };
export const deleteCrop = async (_id: string) => { throw notImplemented(); };
