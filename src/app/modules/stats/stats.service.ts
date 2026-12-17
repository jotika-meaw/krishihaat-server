import { notImplemented } from '../../utils/AppError';
import type { AdminStats, OperatorStats } from './stats.interface';

// Both are MongoDB aggregation pipelines ($match, $group, $sum) in Phase 3.
export const getAdminStats = async (): Promise<AdminStats> => { throw notImplemented(); };
export const getOperatorStats = async (_email: string): Promise<OperatorStats> => { throw notImplemented(); };
