import { notImplemented } from '../../utils/AppError';

export const handleSuccess = async (_tranId: string, _body: unknown): Promise<string> => { throw notImplemented(); };
export const handleFail = async (_tranId: string): Promise<string> => { throw notImplemented(); };
export const handleCancel = async (_tranId: string): Promise<string> => { throw notImplemented(); };
export const handleIpn = async (_body: unknown) => { throw notImplemented(); };
export const getMyPayments = async (_email: string) => { throw notImplemented(); };
