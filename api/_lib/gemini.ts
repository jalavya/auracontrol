import { GoogleGenAI, Type, type Schema } from '@google/genai';
import type { z } from 'zod';
import {
  AgentResponseSchema,
  type AgentRequest,
  type AgentResponse,
} from '../../src/lib/agentSchema';
import { AGENT_SYSTEM_INSTRUCTION, buildAgentUserPrompt } from './prompts';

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
  runAgent(request: AgentRequest): Promise<AgentResponse>;
}

const AGENT_JSON_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    say: {
      type: Type.STRING,
      description: 'Concise plain-text spoken reply (max 300 characters).',
    },
    actions: {
      type: Type.ARRAY,
      description: 'At most 4 card operations.',
      items: {
        type: Type.OBJECT,
        properties: {
          op: {
            type: Type.STRING,
            enum: [
              'create_steps',
              'create_checklist',
              'create_note',
              'create_timer',
              'focus_card',
              'close_card',
              'read_card',
            ],
          },
          id: { type: Type.STRING },
          title: { type: Type.STRING },
          body: { type: Type.STRING },
          seconds: { type: Type.INTEGER },
          items: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          steps: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                detail: { type: Type.STRING },
                durationMin: { type: Type.INTEGER },
              },
              required: ['title', 'detail'],
            },
          },
        },
        required: ['op'],
      },
    },
  },
  required: ['say', 'actions'],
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

function parseAndValidate<T>(
  rawText: string,
  schema: z.ZodType<T>,
): { ok: true; data: T } | { ok: false; error: string } {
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
      error: result.error.issues
        .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
        .join('; '),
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
        'Repair the response so it strictly satisfies the schema and constraints. Include only fields valid for each op. Return JSON only.',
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
    runAgent(request: AgentRequest): Promise<AgentResponse> {
      return runWithRepair({
        systemInstruction: AGENT_SYSTEM_INSTRUCTION,
        prompt: buildAgentUserPrompt(request),
        responseSchema: AGENT_JSON_SCHEMA,
        outputSchema: AgentResponseSchema,
      });
    },
  };
}
