export interface AdminStats {
  totalUsers: number;
  totalOperators: number;
  operatorsWaiting: number;
  totalBatches: number;
  openBatches: number;
  totalRevenue: number;
  revenueByCategory: { category: string; revenue: number }[];
  ordersPerMonth: { month: string; orders: number }[];
}

export interface OperatorStats {
  totalBatches: number;
  openBatches: number;
  totalKgSold: number;
  totalRevenue: number;
}

export interface BuyerStats {
  totalOrders: number;
  activeOrders: number;
  totalKgPurchased: number;
  totalSpent: number;
}
