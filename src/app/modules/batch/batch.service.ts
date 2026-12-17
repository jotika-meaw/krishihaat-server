import { Types, type FilterQuery, type SortOrder } from 'mongoose';
import { AppError } from '../../utils/AppError';
import type { BatchStatus } from '../../utils/constants';
import { Crop } from '../crop/crop.model';
import { Order } from '../order/order.model';
import { Payment } from '../payment/payment.model';
import { User } from '../user/user.model';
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
      .select('-operatorEmail')
      .lean(),
    Batch.countDocuments(filter),
  ]);
  return { batches, total, page, limit, totalPages: Math.ceil(total / limit) };
}

/** The six newest open batches that still have kilos left (home page). */
export const getLatestBatches = () =>
  Batch.find({ status: 'open', availableKg: { $gt: 0 } }).sort({ createdAt: -1 }).limit(6).select('-operatorEmail').lean();

export async function getBatchById(id: string) {
  const batch = await Batch.findById(id).select('-operatorEmail').lean();
  if (!batch) throw new AppError(404, 'Batch not found');
  return batch;
}

interface CreateBatchData {
  cropId: string;
  title: string;
  description: string;
  image: string;
  district: string;
  harvestDate: Date;
  totalKg: number;
  pricePerKg: number;
  minOrderKg: number;
  deliveryCharge: number;
}

type UpdateBatchData = Partial<CreateBatchData>;
type BatchStatusTarget = 'dispatched' | 'delivered' | 'cancelled';

/** Loads a batch and checks the caller owns it (404 if missing, 403 if another operator's). */
async function getOwnedBatch(email: string, id: string) {
  const batch = await Batch.findById(id).lean();
  if (!batch) throw new AppError(404, 'Batch not found');
  if (batch.operatorEmail !== email) throw new AppError(403, 'Forbidden: this batch belongs to another operator');
  return batch;
}

export const createBatch = async (email: string, data: CreateBatchData) => {
  const user = await User.findOne({ email }).lean();
  if (!user) throw new AppError(401, 'Unauthorized: account not found');
  if (!user.farmName?.trim()) throw new AppError(400, 'Add a farm name to your profile before publishing a batch');
  const crop = await Crop.findById(data.cropId).lean();
  if (!crop || !crop.isActive) throw new AppError(400, 'This crop is not available for new batches');
  const batch = new Batch({
    ...data,
    cropId: crop._id,
    cropName: crop.name,
    category: crop.category,
    availableKg: data.totalKg,
    status: 'open',
    operatorName: user.name,
    operatorEmail: email,
    farmName: user.farmName,
  });
  await batch.save();
  return batch.toObject();
};

export const updateBatch = async (email: string, id: string, data: UpdateBatchData) => {
  const batch = await getOwnedBatch(email, id);
  if (batch.status !== 'open') {
    throw new AppError(400, `Only open batches can be edited; this batch is ${batch.status}`);
  }

  // Only editable fields are copied across; totalKg is handled separately below.
  const fields: Record<string, unknown> = {};
  if (data.cropId !== undefined) fields.cropId = data.cropId;
  if (data.title !== undefined) fields.title = data.title;
  if (data.description !== undefined) fields.description = data.description;
  if (data.image !== undefined) fields.image = data.image;
  if (data.district !== undefined) fields.district = data.district;
  if (data.harvestDate !== undefined) fields.harvestDate = data.harvestDate;
  if (data.pricePerKg !== undefined) fields.pricePerKg = data.pricePerKg;
  if (data.minOrderKg !== undefined) fields.minOrderKg = data.minOrderKg;
  if (data.deliveryCharge !== undefined) fields.deliveryCharge = data.deliveryCharge;

  if (data.cropId !== undefined && data.cropId !== String(batch.cropId)) {
    const crop = await Crop.findById(data.cropId).lean();
    if (!crop || !crop.isActive) throw new AppError(400, 'This crop is not available for new batches');
    fields.cropId = crop._id;
    fields.cropName = crop.name;
    fields.category = crop.category;
  }

  const effectiveTotal = data.totalKg ?? batch.totalKg;
  const effectiveMin = data.minOrderKg ?? batch.minOrderKg;
  if (effectiveMin > effectiveTotal) throw new AppError(400, 'Minimum order cannot exceed total kg');

  if (data.totalKg !== undefined && data.totalKg !== batch.totalKg) {
    const newTotal = data.totalKg;
    const soldExpr = { $subtract: ['$totalKg', '$availableKg'] };
    // Pipeline updates are not cast by Mongoose, so a string cropId must become an ObjectId here.
    const pipelineFields = { ...fields };
    if (typeof pipelineFields.cropId === 'string') pipelineFields.cropId = new Types.ObjectId(pipelineFields.cropId);
    // Pipeline update: availableKg is recomputed from the stored values at write time,
    // so a payment deducting stock concurrently is never overwritten.
    const updated = await Batch.findOneAndUpdate(
      { _id: id, operatorEmail: email, status: 'open', $expr: { $gte: [newTotal, soldExpr] } },
      [{ $set: { ...pipelineFields, availableKg: { $subtract: [newTotal, soldExpr] }, totalKg: newTotal } }],
      { new: true },
    ).lean();
    if (!updated) {
      const fresh = await Batch.findById(id).lean();
      if (!fresh) throw new AppError(404, 'Batch not found');
      if (fresh.operatorEmail !== email) throw new AppError(403, 'Forbidden: this batch belongs to another operator');
      if (fresh.status !== 'open') {
        throw new AppError(400, `Only open batches can be edited; this batch is ${fresh.status}`);
      }
      throw new AppError(400, `Total kg cannot be below the ${fresh.totalKg - fresh.availableKg} kg already sold`);
    }
    return updated;
  }

  if (data.totalKg !== undefined) fields.totalKg = data.totalKg;
  if (Object.keys(fields).length === 0) return batch;
  const updated = await Batch.findOneAndUpdate(
    { _id: id, operatorEmail: email, status: 'open' },
    { $set: fields },
    { new: true, runValidators: true },
  ).lean();
  if (!updated) {
    const fresh = await Batch.findById(id).lean();
    if (!fresh) throw new AppError(404, 'Batch not found');
    if (fresh.operatorEmail !== email) throw new AppError(403, 'Forbidden: this batch belongs to another operator');
    if (fresh.status !== 'open') {
      throw new AppError(400, `Only open batches can be edited; this batch is ${fresh.status}`);
    }
    throw new AppError(400, 'This batch could not be updated');
  }
  return updated;
};

export const deleteBatch = async (email: string, id: string) => {
  const batch = await getOwnedBatch(email, id);
  const blocking = await Order.countDocuments({
    batchId: batch._id,
    $or: [
      { status: { $in: ['confirmed', 'dispatched', 'delivered'] } },
      { paymentStatus: { $in: ['paid', 'refund_pending'] } },
    ],
  });
  if (blocking > 0) throw new AppError(400, 'This batch has confirmed or paid orders and cannot be deleted');
  await Order.deleteMany({ batchId: batch._id, status: { $in: ['pending', 'failed'] } });
  await Batch.findByIdAndDelete(id);
};

const TRANSITIONS: Partial<Record<BatchStatus, readonly BatchStatus[]>> = {
  open: ['dispatched', 'cancelled'],
  dispatched: ['delivered'],
};

export const updateBatchStatus = async (email: string, id: string, status: BatchStatusTarget) => {
  const requiredFrom = (Object.entries(TRANSITIONS) as [BatchStatus, readonly BatchStatus[]][])
    .find(([, targets]) => targets.includes(status))?.[0];
  const batch = requiredFrom
    ? await Batch.findOneAndUpdate({ _id: id, operatorEmail: email, status: requiredFrom }, { status }, { new: true }).lean()
    : null;
  if (!batch) {
    const fresh = await Batch.findById(id).lean();
    if (!fresh) throw new AppError(404, 'Batch not found');
    if (fresh.operatorEmail !== email) throw new AppError(403, 'Forbidden: this batch belongs to another operator');
    throw new AppError(400, `Cannot change a ${fresh.status} batch to ${status}`);
  }

  let ordersUpdated = 0;
  if (status === 'dispatched') {
    const result = await Order.updateMany(
      { batchId: batch._id, status: 'confirmed' },
      { $set: { status: 'dispatched' } },
    );
    ordersUpdated = result.modifiedCount;
  } else if (status === 'delivered') {
    const result = await Order.updateMany(
      { batchId: batch._id, status: 'dispatched' },
      { $set: { status: 'delivered' } },
    );
    ordersUpdated = result.modifiedCount;
  } else {
    const confirmed = await Order.updateMany(
      { batchId: batch._id, status: 'confirmed' },
      { $set: { status: 'cancelled', paymentStatus: 'refund_pending' } },
    );
    const pending = await Order.updateMany(
      { batchId: batch._id, status: 'pending' },
      { $set: { status: 'cancelled' } },
    );
    ordersUpdated = confirmed.modifiedCount + pending.modifiedCount;
  }
  return { batch, ordersUpdated };
};

export const getBatchOrders = async (email: string, id: string) => {
  const batch = await getOwnedBatch(email, id);
  const [orders, revenueRows] = await Promise.all([
    Order.find({ batchId: batch._id }).sort({ createdAt: -1 }).lean(),
    Payment.aggregate<{ _id: null; total: number }>([
      { $match: { batchId: batch._id, status: 'VALID' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
  ]);
  return {
    batch,
    orders,
    summary: {
      totalOrders: orders.filter((order) => order.paymentStatus === 'paid' || order.paymentStatus === 'refund_pending').length,
      kgSold: batch.totalKg - batch.availableKg,
      kgLeft: batch.availableKg,
      revenue: revenueRows[0]?.total ?? 0,
    },
  };
};

export const getMyBatches = async (email: string, query: { status?: BatchStatus } = {}) => {
  const filter: FilterQuery<IBatch> = { operatorEmail: email };
  if (query.status) filter.status = query.status;
  const batches = await Batch.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  return batches.map((batch) => ({ ...batch, soldKg: batch.totalKg - batch.availableKg }));
};
