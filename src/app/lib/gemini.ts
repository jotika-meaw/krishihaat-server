import { GoogleGenAI } from '@google/genai';
import type { Schema } from '@google/genai';
import { config } from '../config';
import { AppError } from '../utils/AppError';

let client: GoogleGenAI | undefined;

function getClient(): GoogleGenAI {
  if (!config.gemini.apiKey) throw new AppError(503, 'The AI assistant is not configured yet');
  client ??= new GoogleGenAI({ apiKey: config.gemini.apiKey });
  return client;
}

export interface GenerateOptions {
  contents: string;
  systemInstruction?: string;
  temperature?: number;
  responseMimeType?: string;
  responseSchema?: Schema;
}

function isRateLimitError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { status, code, message } = error as { status?: unknown; code?: unknown; message?: unknown };
  if (status === 429 || code === 429 || status === '429' || code === '429') return true;
  const text = typeof message === 'string' ? message : '';
  return text.includes('429') || text.includes('RESOURCE_EXHAUSTED');
}

/** Calls Gemini and returns the trimmed reply text, mapping SDK errors to AppErrors. */
export const generateWithGemini = async ({
  contents,
  systemInstruction,
  temperature = 0.7,
  responseMimeType,
  responseSchema,
}: GenerateOptions): Promise<string> => {
  const ai = getClient();
  let text: string | undefined;
  try {
    const response = await ai.models.generateContent({
      model: config.gemini.model,
      contents,
      // Give up after 25 s so a slow model returns a friendly error instead of hanging the request.
      config: { systemInstruction, responseMimeType, responseSchema, temperature, abortSignal: AbortSignal.timeout(25_000) },
    });
    text = response.text;
  } catch (error) {
    if (isRateLimitError(error)) {
      throw new AppError(429, 'The assistant has hit its free-tier limit. Please try again in a minute.');
    }
    throw new AppError(502, 'The assistant could not answer right now. Please try again.');
  }
  if (!text || !text.trim()) {
    throw new AppError(502, 'The assistant could not answer right now. Please try again.');
  }
  return text.trim();
};
