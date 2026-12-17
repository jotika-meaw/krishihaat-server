import type { CropCategory } from '../../utils/constants';

export interface ICrop {
  name: string;
  category: CropCategory;
  image: string;
  season: string;
  description: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
