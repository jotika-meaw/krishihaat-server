import type { FilterQuery, SortOrder } from 'mongoose';
import { AppError, notImplemented } from '../../utils/AppError';
import type { BatchQuery, BatchSort, IBatch } from './batch.interface';
import { Batch } from './batch.model';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SORTS: Record<BatchSort, Record<string, SortOrder>> = {
  'price-asc': { pricePerKg: 1, _id: 1 },
  'price-desc': { pricePerKg: -1, _id: 1 },
  'harvest-asc': { harvestDate: 1, _id: 1 },
};

/** Open batches with server-side search, filters, sort and pagination (challenges 1 and 3). */
export async function getBatches({ search, category, district, sort, page, limit }: BatchQuery) {
  const filter: FilterQuery<IBatch> = { status: 'open' };
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ title: rx }, { cropName: rx }];
  }
  if (category) filter.category = category;
  if (district) filter.district = district;

  const [batches, total] = await Promise.all([
    Batch.find(filter)
      .sort(sort ? SORTS[sort] : { createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Batch.countDocuments(filter),
  ]);
  return { batches, total, page, limit, totalPages: Math.ceil(total / limit) };
}

/** The six newest open batches that still have kilos left (home page). */
export const getLatestBatches = () =>
  Batch.find({ status: 'open', availableKg: { $gt: 0 } }).sort({ createdAt: -1 }).limit(6).lean();

export async function getBatchById(id: string) {
  const batch = await Batch.findById(id).lean();
  if (!batch) throw new AppError(404, 'Batch not found');
  return batch;
}

export const createBatch = async (_email: string, _data: unknown) => { throw notImplemented(); };
export const updateBatch = async (_email: string, _id: string, _data: unknown) => { throw notImplemented(); };
export const deleteBatch = async (_email: string, _id: string) => { throw notImplemented(); };
export const updateBatchStatus = async (_email: string, _id: string, _status: string) => { throw notImplemented(); };
export const getBatchOrders = async (_email: string, _id: string) => { throw notImplemented(); };
export const getMyBatches = async (_email: string) => { throw notImplemented(); };
