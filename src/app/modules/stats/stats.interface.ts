export interface AdminStats {
  totalUsers: number;
  totalOperators: number;
  operatorsWaiting: number;
  totalBatches: number;
  totalRevenue: number;
  revenueByCategory: { category: string; revenue: number }[];
}

export interface OperatorStats {
  totalBatches: number;
  openBatches: number;
  totalKgSold: number;
  totalRevenue: number;
}
