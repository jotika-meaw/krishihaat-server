import { catchAsync } from '../../utils/catchAsync';
import { sendResponse } from '../../utils/sendResponse';
import * as CropService from './crop.service';

export const getAllCrops = catchAsync(async (req, res) => {
  const data = await CropService.getAllCrops(req.query);
  sendResponse(res, { message: 'Crops loaded', data });
});
export const getCropById = catchAsync(async (req, res) => {
  const data = await CropService.getCropById(String(req.params.id));
  sendResponse(res, { message: 'Crop loaded', data });
});
export const createCrop = catchAsync(async (req, res) => {
  const data = await CropService.createCrop(req.body);
  sendResponse(res, { statusCode: 201, message: 'Crop created', data });
});
export const updateCrop = catchAsync(async (req, res) => {
  const data = await CropService.updateCrop(String(req.params.id), req.body);
  sendResponse(res, { message: 'Crop updated', data });
});
export const deleteCrop = catchAsync(async (req, res) => {
  await CropService.deleteCrop(String(req.params.id));
  sendResponse(res, { message: 'Crop deleted' });
});
