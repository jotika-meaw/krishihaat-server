import type { Role } from '../../utils/constants';

export interface IUser {
  name: string;
  email: string;
  image?: string;
  emailVerified: boolean;
  role: Role;
  phone?: string;
  district?: string;
  address?: string;
  farmName?: string;
  isVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
}
