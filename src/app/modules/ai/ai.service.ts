import { notImplemented } from '../../utils/AppError';
import type { AssistantRequest, BatchDescriptionRequest } from './ai.interface';

// Gemini is called only from here; the key never leaves the server.
export const askHarvestAssistant = async (_email: string, _req: AssistantRequest) => { throw notImplemented(); };
export const writeBatchDescription = async (_req: BatchDescriptionRequest) => { throw notImplemented(); };
