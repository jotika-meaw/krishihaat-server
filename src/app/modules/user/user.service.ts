import type { FilterQuery } from 'mongoose';
import { AppError } from '../../utils/AppError';
import { BATCH_STATUS, ROLES, TRANSACTION_STATUS } from '../../utils/constants';
import type { BatchStatus, Role, TransactionStatus } from '../../utils/constants';
import { Batch } from '../batch/batch.model';
import type { IBatch } from '../batch/batch.interface';
import { Payment } from '../payment/payment.model';
import type { IPayment } from '../payment/payment.interface';
import { User } from './user.model';
import type { IUser } from './user.interface';

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

function parsePagination(query: Record<string, unknown>) {
  const pageValue = Number(query.page ?? 1);
  const limitValue = Number(query.limit ?? 20);
  const page = Number.isFinite(pageValue) && pageValue >= 1 ? Math.floor(pageValue) : 1;
  const limit = Number.isFinite(limitValue) && limitValue >= 1 ? Math.min(100, Math.floor(limitValue)) : 20;
  return { page, limit };
}

interface RoleCountRow {
  _id: { role?: string; isVerified?: boolean } | null;
  count: number;
}

/** All role counts (waiting = unverified operators) in a single aggregation. */
async function getUserCounts() {
  const rows = (await User.aggregate([
    { $group: { _id: { role: '$role', isVerified: '$isVerified' }, count: { $sum: 1 } } },
  ])) as unknown as RoleCountRow[];
  const counts = { all: 0, user: 0, operator: 0, admin: 0, waiting: 0 };
  for (const row of rows) {
    counts.all += row.count;
    const role = row._id?.role;
    if (role === 'user' || role === 'operator' || role === 'admin') counts[role] += row.count;
    if (role === 'operator' && row._id?.isVerified !== true) counts.waiting += row.count;
  }
  return counts;
}

export const getMe = async (email: string) => {
  const user = await User.findOne({ email: email.toLowerCase() }).lean();
  if (!user) throw new AppError(404, 'User not found');
  return user;
};

const PROFILE_FIELDS = ['name', 'image', 'phone', 'district', 'address'] as const;

export const updateMe = async (email: string, data: unknown) => {
  const existing = await User.findOne({ email: email.toLowerCase() }).select('role').lean();
  if (!existing) throw new AppError(404, 'User not found');

  const body = asRecord(data);
  const update: Record<string, string> = {};
  for (const field of PROFILE_FIELDS) {
    const value = body[field];
    if (typeof value === 'string' && value.trim()) update[field] = value.trim();
  }
  // farmName only applies to operators; email and role can never change here.
  if (existing.role === 'operator' && typeof body.farmName === 'string' && body.farmName.trim()) {
    update.farmName = body.farmName.trim();
  }
  // Phone is optional, so an empty value removes the saved number.
  const clearPhone = body.phone === '';
  if (Object.keys(update).length === 0 && !clearPhone) return getMe(email);

  const user = await User.findOneAndUpdate(
    { email: email.toLowerCase() },
    { $set: update, ...(clearPhone ? { $unset: { phone: 1 } } : {}) },
    { new: true, runValidators: true },
  ).lean();
  if (!user) throw new AppError(404, 'User not found');
  return user;
};

export const getAllUsers = async (query: unknown) => {
  const q = asRecord(query);
  const { page, limit } = parsePagination(q);
  const filter: FilterQuery<IUser> = {};
  if (typeof q.role === 'string' && (ROLES as readonly string[]).includes(q.role)) {
    filter.role = q.role as Role;
  }
  if (typeof q.search === 'string' && q.search.trim()) {
    const rx = new RegExp(escapeRegex(q.search.trim()), 'i');
    filter.$or = [{ name: rx }, { email: rx }];
  }

  const [users, total, counts] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(filter),
    getUserCounts(),
  ]);
  return { users, total, page, limit, totalPages: Math.ceil(total / limit), counts };
};

export const setOperatorVerified = async (id: string, isVerified: boolean) => {
  if (typeof isVerified !== 'boolean') throw new AppError(400, 'isVerified must be true or false');
  if (!/^[a-f\d]{24}$/i.test(id)) throw new AppError(404, 'User not found');
  const existing = await User.findById(id).lean();
  if (!existing) throw new AppError(404, 'User not found');
  if (existing.role !== 'operator') throw new AppError(400, 'Only operator accounts can be verified');
  const user = await User.findByIdAndUpdate(id, { $set: { isVerified } }, { new: true }).lean();
  if (!user) throw new AppError(404, 'User not found');
  return user;
};

interface StatusCountRow {
  _id: string | null;
  count: number;
}

export const getAllBatchesForAdmin = async (query: unknown) => {
  const q = asRecord(query);
  const { page, limit } = parsePagination(q);
  const filter: FilterQuery<IBatch> = {};
  if (typeof q.status === 'string' && (BATCH_STATUS as readonly string[]).includes(q.status)) {
    filter.status = q.status as BatchStatus;
  }

  const [batches, total, rows] = await Promise.all([
    Batch.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Batch.countDocuments(filter),
    Batch.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]) as unknown as Promise<StatusCountRow[]>,
  ]);
  const counts: Record<BatchStatus, number> = { open: 0, dispatched: 0, delivered: 0, cancelled: 0 };
  for (const row of rows) {
    if (row._id && row._id in counts) counts[row._id as BatchStatus] += row.count;
  }
  return {
    batches: batches.map((b) => ({ ...b, soldKg: b.totalKg - b.availableKg })),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    counts,
    statusCounts: counts,
  };
};

export const getAllPayments = async (query: unknown) => {
  const q = asRecord(query);
  const { page, limit } = parsePagination(q);
  const filter: FilterQuery<IPayment> = {};
  if (typeof q.status === 'string' && (TRANSACTION_STATUS as readonly string[]).includes(q.status)) {
    filter.status = q.status as TransactionStatus;
  }

  const [payments, total, revenueRows] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Payment.countDocuments(filter),
    Payment.aggregate([
      { $match: { status: 'VALID' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]) as unknown as Promise<{ total: number }[]>,
  ]);
  return {
    payments,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    totalValidRevenue: revenueRows[0]?.total ?? 0,
  };
};
