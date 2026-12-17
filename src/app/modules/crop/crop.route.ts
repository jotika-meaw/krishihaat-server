import { Router } from 'express';
import { verifyAdmin, verifyToken } from '../../middlewares/auth';
import { validateRequest } from '../../middlewares/validateRequest';
import * as CropController from './crop.controller';
import { createCropSchema, updateCropSchema } from './crop.validation';

/** Mounted at /api/crops */
export const cropRoutes = Router()
  .get('/', CropController.getAllCrops)
  .get('/:id', CropController.getCropById)
  .post('/', verifyToken, verifyAdmin, validateRequest(createCropSchema), CropController.createCrop)
  .patch('/:id', verifyToken, verifyAdmin, validateRequest(updateCropSchema), CropController.updateCrop)
  .delete('/:id', verifyToken, verifyAdmin, CropController.deleteCrop);
