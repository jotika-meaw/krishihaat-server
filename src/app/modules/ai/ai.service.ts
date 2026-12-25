import { Type } from '@google/genai';
import type { Schema } from '@google/genai';
import { generateWithGemini } from '../../lib/gemini';
import { AppError } from '../../utils/AppError';
import { Batch } from '../batch/batch.model';
import { Crop } from '../crop/crop.model';
import type {
  AssistantRequest,
  AssistantResponse,
  BatchDescriptionRequest,
  BatchSummary,
  RecommendedBatch,
} from './ai.interface';

const ASSISTANT_UNAVAILABLE = 'The assistant could not answer right now. Please try again.';

const ASSISTANT_SYSTEM_INSTRUCTION = [
  'You are the KrishiHaat Harvest Assistant, a friendly farm-produce helper for buyers in Bangladesh.',
  'Answer only about produce, seasons, storage, simple recipes and ordering on KrishiHaat.',
  'Recommend ONLY batches from the provided JSON list, by id; never invent batches, prices or stock.',
  'Prices are in ৳ (BDT).',
  'Be concise (under 120 words).',
  'Politely decline unrelated topics.',
].join(' ');

const ASSISTANT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    reply: { type: Type.STRING },
    recommendations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          batchId: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
        required: ['batchId', 'reason'],
      },
    },
  },
  required: ['reply', 'recommendations'],
};

// Gemini is called only from here (via lib/gemini); the key never leaves the server.
export const askHarvestAssistant = async (
  _email: string,
  { message, history = [] }: AssistantRequest,
): Promise<AssistantResponse> => {
  const [batches, crops] = await Promise.all([
    Batch.find({ status: 'open', availableKg: { $gt: 0 }, harvestDate: { $gte: new Date() } })
      .sort({ harvestDate: 1 })
      .limit(40)
      .select('title cropName category district harvestDate pricePerKg availableKg minOrderKg deliveryCharge farmName')
      .lean(),
    Crop.find({ isActive: true }).select('name category season').lean(),
  ]);

  const batchSummaries: BatchSummary[] = batches.map((b) => ({
    batchId: String(b._id),
    title: b.title,
    cropName: b.cropName,
    category: b.category,
    district: b.district,
    harvestDate: b.harvestDate,
    pricePerKg: b.pricePerKg,
    availableKg: b.availableKg,
    minOrderKg: b.minOrderKg,
    deliveryCharge: b.deliveryCharge,
    farmName: b.farmName,
  }));
  const byId = new Map(batchSummaries.map((b) => [b.batchId, b]));

  const turns = history.slice(-10).map((t) => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text}`);
  const contents = [
    'Available batches (JSON):',
    JSON.stringify(batchSummaries),
    '',
    'Active crops (JSON):',
    JSON.stringify(crops),
    '',
    ...(turns.length > 0 ? ['Conversation so far:', ...turns, ''] : []),
    `User: ${message}`,
    'Reply with JSON only: { "reply": "...", "recommendations": [{ "batchId": "...", "reason": "..." }] }, using only batch ids from the list above.',
  ].join('\n');

  const text = await generateWithGemini({
    contents,
    systemInstruction: ASSISTANT_SYSTEM_INSTRUCTION,
    temperature: 0.4,
    responseMimeType: 'application/json',
    responseSchema: ASSISTANT_SCHEMA,
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new AppError(502, ASSISTANT_UNAVAILABLE);
  }
  if (typeof parsed !== 'object' || parsed === null) throw new AppError(502, ASSISTANT_UNAVAILABLE);
  const record = parsed as Record<string, unknown>;
  const reply = typeof record.reply === 'string' ? record.reply : '';
  if (!reply.trim()) throw new AppError(502, ASSISTANT_UNAVAILABLE);

  const rawRecommendations = Array.isArray(record.recommendations) ? record.recommendations : [];
  const recommendations: RecommendedBatch[] = [];
  const seen = new Set<string>();
  for (const item of rawRecommendations) {
    if (recommendations.length >= 3) break;
    if (typeof item !== 'object' || item === null) continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.batchId !== 'string') continue;
    const summary = byId.get(rec.batchId);
    if (!summary || seen.has(rec.batchId)) continue;
    seen.add(rec.batchId);
    recommendations.push({ ...summary, reason: typeof rec.reason === 'string' ? rec.reason : '' });
  }
  return { reply, recommendations };
};

const DESCRIPTION_SYSTEM_INSTRUCTION = [
  'You write marketplace listings for KrishiHaat, a Bangladeshi farm-produce marketplace.',
  'Write an attractive, honest batch description of 70-110 words in plain text only: no markdown, headings or bullet lists.',
  'Do not invent certifications, awards, quantities, prices or any facts that are not given in the prompt.',
].join(' ');

export const writeBatchDescription = async ({ cropId, district, keywords }: BatchDescriptionRequest) => {
  if (!/^[a-f\d]{24}$/i.test(cropId)) throw new AppError(404, 'Crop not found');
  const crop = await Crop.findById(cropId).lean();
  if (!crop) throw new AppError(404, 'Crop not found');

  const contents = [
    `Crop: ${crop.name} (${crop.category}, season: ${crop.season})`,
    `District: ${district}`,
    ...(keywords ? [`Keywords: ${keywords}`] : []),
    'Write the batch description now, using only the facts above.',
  ].join('\n');

  const description = await generateWithGemini({
    contents,
    systemInstruction: DESCRIPTION_SYSTEM_INSTRUCTION,
    temperature: 0.7,
  });
  return { description };
};
