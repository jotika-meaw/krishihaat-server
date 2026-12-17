import type { CropCategory } from '../../utils/constants';

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

export interface AssistantRequest {
  message: string;
  history?: ChatMessage[];
}

export interface BatchDescriptionRequest {
  cropId: string;
  district: string;
  keywords: string;
}

export interface BatchSummary {
  batchId: string;
  title: string;
  cropName: string;
  category: CropCategory;
  district: string;
  harvestDate: Date;
  pricePerKg: number;
  availableKg: number;
  minOrderKg: number;
  deliveryCharge: number;
  farmName: string;
}

export type RecommendedBatch = BatchSummary & { reason: string };

export interface AssistantResponse {
  reply: string;
  recommendations: RecommendedBatch[];
}
