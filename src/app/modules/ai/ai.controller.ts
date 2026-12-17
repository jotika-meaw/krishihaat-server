import { catchAsync } from '../../utils/catchAsync';
import { sendResponse } from '../../utils/sendResponse';
import * as AiService from './ai.service';

export const assistant = catchAsync(async (req, res) => {
  const data = await AiService.askHarvestAssistant(req.user!.email, req.body);
  sendResponse(res, { message: 'Assistant replied', data });
});
export const batchDescription = catchAsync(async (req, res) => {
  const data = await AiService.writeBatchDescription(req.body);
  sendResponse(res, { message: 'Description written', data });
});
