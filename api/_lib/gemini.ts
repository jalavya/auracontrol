import { GoogleGenAI, Type, type Schema } from '@google/genai';
import type { z } from 'zod';
import {
  AssistResponseSchema,
  IntentResponseSchema,
  type AssistRequest,
  type AssistResponse,
  type IntentRequest,
  type IntentResponse,
} from '../../src/lib/schemas';
import {
  ASSIST_SYSTEM_INSTRUCTION,
  INTENT_SYSTEM_INSTRUCTION,
  buildAssistUserPrompt,
  buildIntentUserPrompt,
} from './prompts';

export const DEFAULT_GEMINI_TIMEOUT_MS = 18_000;

export interface GeminiClient {
  generateJson(params: {
    model: string;
    systemInstruction: string;
    prompt: string;
    responseSchema: Schema;
    signal: AbortSignal;
  }): Promise<string>;
}

export interface GeminiService {
  generateIntent(request: IntentRequest): Promise<IntentResponse>;
  generateAssist(request: AssistRequest): Promise<AssistResponse>;
}

const INTENT_JSON_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Short workspace title (2 to 120 chars).' },
    goal: { type: Type.STRING, description: 'Concise restatement of the goal (3 to 500 chars).' },
    category: {
      type: Type.STRING,
      enum: ['cooking', 'study', 'repair', 'custom'],
      description: 'Best matching workspace category.',
    },
    language: {
      type: Type.STRING,
      enum: ['en', 'hi'],
      description: 'Language code of the output text.',
    },
    steps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: {
            type: Type.STRING,
            description: 'Unique alphanumeric/hyphen/underscore identifier such as step-1.',
          },
          title: { type: Type.STRING, description: 'Actionable step title (2 to 120 chars).' },
          detail: { type: Type.STRING, description: 'Clear step instructions (4 to 1200 chars).' },
          durationSeconds: {
            type: Type.INTEGER,
            description: 'Optional estimated duration in seconds (0 or 5 to 3600).',
          },
        },
        required: ['id', 'title', 'detail'],
      },
    },
  },
  required: ['title', 'goal', 'category', 'language', 'steps'],
};

const ASSIST_JSON_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Short heading for the helper reply.' },
    answer: { type: Type.STRING, description: 'Helpful plain-text answer for the current step.' },
    keyPoints: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '1 to 5 concise actionable bullet points.',
    },
  },
  required: ['title', 'answer', 'keyPoints'],
};

export function createSdkGeminiClient(apiKey: string): GeminiClient {
  const ai = new GoogleGenAI({ apiKey });

  return {
    async generateJson({ model, systemInstruction, prompt, responseSchema, signal }) {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema,
          temperature: 0.3,
          abortSignal: signal,
        },
      });
      return response.text ?? '';
    },
  };
}

function stripOptionalCodeFence(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    const lines = trimmed.split('\n');
    if (lines.length >= 3 && lines[lines.length - 1]?.trim().startsWith('```')) {
      return lines.slice(1, -1).join('\n').trim();
    }
  }
  return trimmed;
}

function parseAndValidate<T>(rawText: string, schema: z.ZodType<T>): { ok: true; data: T } | { ok: false; error: string } {
  const cleaned = stripOptionalCodeFence(rawText);
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch {
    return { ok: false, error: 'Output was not valid JSON.' };
  }

  const result = schema.safeParse(parsedJson);
  if (!result.success) {
    return {
      ok: false,
      error: result.error.issues.map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`).join('; '),
    };
  }
  return { ok: true, data: result.data };
}

export class GeminiOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiOutputError';
  }
}

export function createGeminiService(options: {
  client: GeminiClient;
  model: string;
  timeoutMs?: number;
}): GeminiService {
  const timeoutMs = options.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS;

  async function runWithRepair<T>(params: {
    systemInstruction: string;
    prompt: string;
    responseSchema: Schema;
    outputSchema: z.ZodType<T>;
  }): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);

    try {
      const firstRaw = await options.client.generateJson({
        model: options.model,
        systemInstruction: params.systemInstruction,
        prompt: params.prompt,
        responseSchema: params.responseSchema,
        signal: controller.signal,
      });

      const firstAttempt = parseAndValidate(firstRaw, params.outputSchema);
      if (firstAttempt.ok) {
        return firstAttempt.data;
      }

      const repairPrompt = [
        'Your previous JSON output failed strict validation.',
        `Validation error: ${firstAttempt.error}`,
        'Repair the response so it strictly satisfies the schema and constraints. Return JSON only.',
        `Original request:\n${params.prompt}`,
      ].join('\n\n');

      const repairRaw = await options.client.generateJson({
        model: options.model,
        systemInstruction: params.systemInstruction,
        prompt: repairPrompt,
        responseSchema: params.responseSchema,
        signal: controller.signal,
      });

      const secondAttempt = parseAndValidate(repairRaw, params.outputSchema);
      if (secondAttempt.ok) {
        return secondAttempt.data;
      }

      throw new GeminiOutputError('Model output failed validation after repair.');
    } catch (error) {
      if (error instanceof GeminiOutputError) {
        throw error;
      }
      throw new GeminiOutputError('Model request failed or timed out.');
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    generateIntent(request: IntentRequest): Promise<IntentResponse> {
      return runWithRepair({
        systemInstruction: INTENT_SYSTEM_INSTRUCTION,
        prompt: buildIntentUserPrompt(request),
        responseSchema: INTENT_JSON_SCHEMA,
        outputSchema: IntentResponseSchema,
      });
    },
    generateAssist(request: AssistRequest): Promise<AssistResponse> {
      return runWithRepair({
        systemInstruction: ASSIST_SYSTEM_INSTRUCTION,
        prompt: buildAssistUserPrompt(request),
        responseSchema: ASSIST_JSON_SCHEMA,
        outputSchema: AssistResponseSchema,
      });
    },
  };
}
