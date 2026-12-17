import { Batch } from '../batch/batch.model';
import { Order } from '../order/order.model';
import { Payment } from '../payment/payment.model';
import { User } from '../user/user.model';
import type { AdminStats, BuyerStats, OperatorStats } from './stats.interface';

interface RoleCountRow {
  _id: { role?: string; isVerified?: boolean } | null;
  count: number;
}

interface StatusCountRow {
  _id: string | null;
  count: number;
}

/** Sum of VALID payment amounts, optionally narrowed by extra $match fields. */
async function sumValidPayments(extraMatch: Record<string, string> = {}): Promise<number> {
  const rows = (await Payment.aggregate([
    { $match: { status: 'VALID', ...extraMatch } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ])) as unknown as { total: number }[];
  return rows[0]?.total ?? 0;
}

export const getAdminStats = async (): Promise<AdminStats> => {
  const now = new Date();
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));

  const [userRows, batchRows, totalRevenue, revenueByCategory, monthlyRows] = await Promise.all([
    User.aggregate([
      { $group: { _id: { role: '$role', isVerified: '$isVerified' }, count: { $sum: 1 } } },
    ]) as unknown as Promise<RoleCountRow[]>,
    Batch.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]) as unknown as Promise<StatusCountRow[]>,
    sumValidPayments(),
    Payment.aggregate([
      { $match: { status: 'VALID' } },
      { $lookup: { from: 'batches', localField: 'batchId', foreignField: '_id', as: 'batch' } },
      { $unwind: '$batch' },
      { $group: { _id: '$batch.category', revenue: { $sum: '$amount' } } },
      { $sort: { revenue: -1 } },
      { $project: { _id: 0, category: '$_id', revenue: 1 } },
    ]) as unknown as Promise<{ category: string; revenue: number }[]>,
    Payment.aggregate([
      { $match: { status: 'VALID', createdAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, orders: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]) as unknown as Promise<{ _id: string; orders: number }[]>,
  ]);

  let totalUsers = 0;
  let totalOperators = 0;
  let operatorsWaiting = 0;
  for (const row of userRows) {
    totalUsers += row.count;
    const role = row._id?.role;
    if (role === 'operator') {
      totalOperators += row.count;
      if (row._id?.isVerified !== true) operatorsWaiting += row.count;
    }
  }

  let totalBatches = 0;
  let openBatches = 0;
  for (const row of batchRows) {
    totalBatches += row.count;
    if (row._id === 'open') openBatches = row.count;
  }

  // Always return a full 6-month series, zero-filling months without VALID payments.
  const ordersByMonth = new Map(monthlyRows.map((r) => [r._id, r.orders]));
  const ordersPerMonth = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(since.getUTCFullYear(), since.getUTCMonth() + i, 1));
    const month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    return { month, orders: ordersByMonth.get(month) ?? 0 };
  });

  return { totalUsers, totalOperators, operatorsWaiting, totalBatches, openBatches, totalRevenue, revenueByCategory, ordersPerMonth };
};

export const getOperatorStats = async (email: string): Promise<OperatorStats> => {
  const operatorEmail = email.toLowerCase();
  const [batchRows, totalRevenue] = await Promise.all([
    Batch.aggregate([
      { $match: { operatorEmail } },
      {
        $group: {
          _id: null,
          totalBatches: { $sum: 1 },
          openBatches: { $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] } },
          totalKgSold: { $sum: { $subtract: ['$totalKg', '$availableKg'] } },
        },
      },
    ]) as unknown as Promise<{ totalBatches: number; openBatches: number; totalKgSold: number }[]>,
    sumValidPayments({ operatorEmail }),
  ]);
  const row = batchRows[0];
  return {
    totalBatches: row?.totalBatches ?? 0,
    openBatches: row?.openBatches ?? 0,
    totalKgSold: row?.totalKgSold ?? 0,
    totalRevenue,
  };
};

export const getBuyerStats = async (email: string): Promise<BuyerStats> => {
  const buyerEmail = email.toLowerCase();
  const [orderRows, totalSpent] = await Promise.all([
    Order.aggregate([
      { $match: { buyerEmail } },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          activeOrders: { $sum: { $cond: [{ $in: ['$status', ['confirmed', 'dispatched']] }, 1, 0] } },
          totalKgPurchased: {
            $sum: { $cond: [{ $in: ['$status', ['confirmed', 'dispatched', 'delivered']] }, '$quantityKg', 0] },
          },
        },
      },
    ]) as unknown as Promise<{ totalOrders: number; activeOrders: number; totalKgPurchased: number }[]>,
    sumValidPayments({ buyerEmail }),
  ]);
  const row = orderRows[0];
  return {
    totalOrders: row?.totalOrders ?? 0,
    activeOrders: row?.activeOrders ?? 0,
    totalKgPurchased: row?.totalKgPurchased ?? 0,
    totalSpent,
  };
};
