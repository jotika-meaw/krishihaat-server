import type { Types } from 'mongoose';
import type { BatchStatus, CropCategory } from '../../utils/constants';

export interface IBatch {
  cropId: Types.ObjectId;
  cropName: string;
  category: CropCategory;
  title: string;
  description: string;
  image: string;
  district: string;
  harvestDate: Date;
  totalKg: number;
  availableKg: number;
  pricePerKg: number;
  minOrderKg: number;
  deliveryCharge: number;
  status: BatchStatus;
  operatorName: string;
  operatorEmail: string;
  farmName: string;
  createdAt: Date;
  updatedAt: Date;
}

export type BatchSort = 'price-asc' | 'price-desc' | 'harvest-asc';

export interface BatchQuery {
  search?: string;
  category?: CropCategory;
  district?: string;
  sort?: BatchSort;
  page: number;
  limit: number;
}
