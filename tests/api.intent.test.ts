// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createGeminiService, type GeminiClient } from '../api/_lib/gemini';
import { createInMemoryRateLimiter } from '../api/_lib/rateLimit';
import { createAssistHandler } from '../api/assist';
import { createHealthHandler } from '../api/health';
import { createIntentHandler } from '../api/intent';
import { ApiClientError, fetchApiHealth, generatePlanFromGoal, requestStepAssist } from '../src/lib/apiClient';

const VALID_INTENT_PAYLOAD = {
  goal: 'Brew pour-over coffee at home',
  stepCount: 3,
  language: 'en' as const,
};

const VALID_INTENT_RESPONSE = {
  title: 'Pour-Over Coffee Guide',
  goal: 'Brew pour-over coffee cleanly',
  category: 'cooking',
  language: 'en',
  steps: [
    { id: 'step-1', title: 'Heat water', detail: 'Heat water to 93 degrees Celsius.', durationSeconds: 120 },
    { id: 'step-2', title: 'Bloom grounds', detail: 'Pour twice the coffee weight of water and wait 30 seconds.' },
    { id: 'step-3', title: 'Finish pour', detail: 'Pour remaining water slowly in concentric circles.' },
  ],
};

const VALID_ASSIST_PAYLOAD = {
  mode: 'explain' as const,
  workspaceTitle: 'Pour-Over Coffee Guide',
  stepId: 'step-2',
  stepTitle: 'Bloom grounds',
  stepDetail: 'Pour twice the coffee weight of water and wait 30 seconds.',
  language: 'en' as const,
};

const VALID_ASSIST_RESPONSE = {
  title: 'Why Blooming Matters',
  answer: 'Blooming releases trapped carbon dioxide from fresh coffee so extraction stays even.',
  keyPoints: ['Use gentle circular pours', 'Wait 30 seconds before main pour'],
};

function postRequest(url: string, body: unknown, headers: Record<string, string> = {}): Request {
  const serialized = typeof body === 'string' ? body : JSON.stringify(body);
  return new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: serialized,
  });
}

describe('API handlers (/api/intent, /api/assist, /api/health)', () => {
  it('returns 200 on valid /api/intent and /api/assist with mocked Gemini', async () => {
    const client: GeminiClient = {
      generateJson: vi
        .fn()
        .mockResolvedValueOnce(JSON.stringify(VALID_INTENT_RESPONSE))
        .mockResolvedValueOnce(JSON.stringify(VALID_ASSIST_RESPONSE)),
    };
    const service = createGeminiService({ client, model: 'gemini-3.8-flash' });
    const intentHandler = createIntentHandler({ geminiService: service, rateLimiter: createInMemoryRateLimiter() });
    const assistHandler = createAssistHandler({ geminiService: service, rateLimiter: createInMemoryRateLimiter() });

    const intentRes = await intentHandler(postRequest('http://localhost/api/intent', VALID_INTENT_PAYLOAD));
    expect(intentRes.status).toBe(200);
    expect(await intentRes.json()).toEqual(VALID_INTENT_RESPONSE);

    const assistRes = await assistHandler(postRequest('http://localhost/api/assist', VALID_ASSIST_PAYLOAD));
    expect(assistRes.status).toBe(200);
    expect(await assistRes.json()).toEqual(VALID_ASSIST_RESPONSE);
  });

  it('returns booleans only on /api/health and rejects POST', async () => {
    const healthHandler = createHealthHandler({
      env: { GEMINI_API_KEY: 'secret-value', GEMINI_MODEL: 'gemini-3.8-flash', APP_ORIGIN: '' },
      rateLimiter: createInMemoryRateLimiter(),
    });

    const getRes = await healthHandler(new Request('http://localhost/api/health', { method: 'GET' }));
    expect(getRes.status).toBe(200);
    const json = (await getRes.json()) as Record<string, unknown>;
    expect(json).toEqual({
      ok: true,
      geminiConfigured: true,
      modelConfigured: true,
      appOriginConfigured: false,
    });
    expect(JSON.stringify(json)).not.toContain('secret-value');

    const postRes = await healthHandler(new Request('http://localhost/api/health', { method: 'POST' }));
    expect(postRes.status).toBe(405);
  });

  it('enforces check order: POST only, JSON content-type, <= 8KB body, APP_ORIGIN, strict zod, rate limit', async () => {
    const client: GeminiClient = {
      generateJson: vi.fn().mockResolvedValue(JSON.stringify(VALID_INTENT_RESPONSE)),
    };
    const service = createGeminiService({ client, model: 'gemini-3.8-flash' });
    const handler = createIntentHandler({
      geminiService: service,
      rateLimiter: createInMemoryRateLimiter({ burstLimit: 1, dailyLimit: 5 }),
      env: { APP_ORIGIN: 'https://auracontrol.example' },
    });

    // 1. Wrong method -> 405
    const wrongMethod = await handler(new Request('http://localhost/api/intent', { method: 'GET' }));
    expect(wrongMethod.status).toBe(405);

    // 2. Wrong content-type -> 415
    const wrongCt = await handler(
      new Request('http://localhost/api/intent', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: '{}',
      }),
    );
    expect(wrongCt.status).toBe(415);

    // 3. Body > 8 KB -> 413
    const hugeBody = JSON.stringify({ goal: 'x'.repeat(9000), stepCount: 3, language: 'en' });
    const tooLarge = await handler(
      postRequest('http://localhost/api/intent', hugeBody, { Origin: 'https://auracontrol.example' }),
    );
    expect(tooLarge.status).toBe(413);

    // 4. Origin mismatch -> 403
    const badOrigin = await handler(
      postRequest('http://localhost/api/intent', VALID_INTENT_PAYLOAD, { Origin: 'https://evil.example' }),
    );
    expect(badOrigin.status).toBe(403);

    // 5. Invalid zod payload -> 400
    const badInput = await handler(
      postRequest(
        'http://localhost/api/intent',
        { goal: 'x', stepCount: 99, language: 'en', extra: true },
        { Origin: 'https://auracontrol.example' },
      ),
    );
    expect(badInput.status).toBe(400);

    // 6. First valid request succeeds, second triggers 429 rate limit
    const okRes = await handler(
      postRequest('http://localhost/api/intent', VALID_INTENT_PAYLOAD, {
        Origin: 'https://auracontrol.example',
      }),
    );
    expect(okRes.status).toBe(200);

    const limitedRes = await handler(
      postRequest('http://localhost/api/intent', VALID_INTENT_PAYLOAD, {
        Origin: 'https://auracontrol.example',
      }),
    );
    expect(limitedRes.status).toBe(429);
  });

  it('enforces daily rate limit cap and resets on UTC day rollover', () => {
    let now = Date.UTC(2026, 0, 1, 10, 0, 0);
    const limiter = createInMemoryRateLimiter({ burstLimit: 100, dailyLimit: 2 });

    expect(limiter.checkAndConsume('ip-1', now).allowed).toBe(true);
    expect(limiter.checkAndConsume('ip-1', now + 1000).allowed).toBe(true);
    expect(limiter.checkAndConsume('ip-1', now + 2000).allowed).toBe(false);

    // Next UTC day resets daily count
    now = Date.UTC(2026, 0, 2, 0, 1, 0);
    expect(limiter.checkAndConsume('ip-1', now).allowed).toBe(true);
  });

  it('performs one repair retry on invalid Gemini output and returns generic 502 on model error or repeated invalid output', async () => {
    // Case 1: first output invalid JSON, repair attempt succeeds
    const generateJsonMock = vi
      .fn<GeminiClient['generateJson']>()
      .mockResolvedValueOnce('not json at all')
      .mockResolvedValueOnce(JSON.stringify(VALID_INTENT_RESPONSE));
    const repairClient: GeminiClient = {
      generateJson: generateJsonMock,
    };
    const repairHandler = createIntentHandler({
      geminiService: createGeminiService({ client: repairClient, model: 'gemini-3.8-flash' }),
      rateLimiter: createInMemoryRateLimiter(),
    });
    const repairedRes = await repairHandler(postRequest('http://localhost/api/intent', VALID_INTENT_PAYLOAD));
    expect(repairedRes.status).toBe(200);
    expect(generateJsonMock).toHaveBeenCalledTimes(2);

    // Case 2: repair still fails schema -> generic 502
    const badBothClient: GeminiClient = {
      generateJson: vi.fn().mockResolvedValue(JSON.stringify({ title: 'Only title' })),
    };
    const badHandler = createIntentHandler({
      geminiService: createGeminiService({ client: badBothClient, model: 'gemini-3.8-flash' }),
      rateLimiter: createInMemoryRateLimiter(),
    });
    const badRes = await badHandler(postRequest('http://localhost/api/intent', VALID_INTENT_PAYLOAD));
    expect(badRes.status).toBe(502);

    // Case 3: underlying SDK throws -> generic 502 without leaking details
    const failingClient: GeminiClient = {
      generateJson: vi.fn().mockRejectedValue(new Error('INTERNAL_KEY_XYZ_ERROR')),
    };
    const failingHandler = createAssistHandler({
      geminiService: createGeminiService({ client: failingClient, model: 'gemini-3.8-flash' }),
      rateLimiter: createInMemoryRateLimiter(),
    });
    const failRes = await failingHandler(postRequest('http://localhost/api/assist', VALID_ASSIST_PAYLOAD));
    expect(failRes.status).toBe(502);
    const failBody = await failRes.text();
    expect(failBody).not.toContain('INTERNAL_KEY_XYZ_ERROR');
  });

  it('handles frontend apiClient success, error status, and cancellation', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify(VALID_INTENT_RESPONSE), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const ws = await generatePlanFromGoal(VALID_INTENT_PAYLOAD);
    expect(ws.isDemo).toBe(false);
    expect(ws.steps).toHaveLength(3);

    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify(VALID_ASSIST_RESPONSE), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const assist = await requestStepAssist(VALID_ASSIST_PAYLOAD);
    expect(assist.title).toBe('Why Blooming Matters');

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ ok: true, geminiConfigured: false, modelConfigured: true, appOriginConfigured: false }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const health = await fetchApiHealth();
    expect(health.ok).toBe(true);

    const controller = new AbortController();
    controller.abort();
    await expect(
      generatePlanFromGoal(VALID_INTENT_PAYLOAD, { signal: controller.signal }),
    ).rejects.toBeInstanceOf(ApiClientError);

    fetchSpy.mockRestore();
  });
});
