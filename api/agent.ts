import { AgentRequestSchema, type AgentRequest, type AgentResponse } from '../src/lib/agentSchema';
import { createApiHandler, type HandlerEnv } from './_lib/handler';
import type { GeminiService } from './_lib/gemini';
import type { RateLimiter } from './_lib/rateLimit';

export interface AgentHandlerDeps {
  geminiService?: GeminiService;
  rateLimiter?: RateLimiter;
  clock?: () => number;
  env?: HandlerEnv;
}

export function createAgentHandler(
  deps: AgentHandlerDeps = {},
): (request: Request) => Promise<Response> {
  return createApiHandler<AgentRequest, AgentResponse>({
    method: 'POST',
    schema: AgentRequestSchema,
    geminiService: deps.geminiService,
    rateLimiter: deps.rateLimiter,
    clock: deps.clock,
    env: deps.env,
    async execute({ input, gemini }) {
      if (!gemini) {
        throw new Error('Gemini service is not configured.');
      }
      return gemini.runAgent(input);
    },
  });
}

const defaultHandler = createAgentHandler();

export default {
  fetch: defaultHandler,
};
