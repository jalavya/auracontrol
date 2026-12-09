// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createGeminiService, type GeminiClient } from '../api/_lib/gemini';
import { createInMemoryRateLimiter } from '../api/_lib/rateLimit';
import { createAgentHandler } from '../api/agent';
import { createHealthHandler } from '../api/health';
import { ApiClientError, fetchApiHealth, sendAgentMessage } from '../src/lib/apiClient';

const VALID_AGENT_REQUEST = {
  message: 'Help me brew pour-over coffee with a 3-minute timer',
  lang: 'en' as const,
  context: {
    cards: [{ id: 'note-1', type: 'note' as const, title: 'Beans', summary: '20g medium-fine' }],
    focusedId: 'note-1',
    recentTurns: [{ role: 'user' as const, text: 'Ready to brew' }],
  },
};

const VALID_AGENT_RESPONSE = {
  say: 'Created a 3-step pour-over plan and a 3-minute brew timer.',
  actions: [
    {
      op: 'create_steps' as const,
      title: 'Pour-Over Coffee',
      steps: [
        { title: 'Heat water', detail: 'Heat water to 93C.', durationMin: 2 },
        { title: 'Bloom grounds', detail: 'Pour 40g water and wait 30 seconds.' },
        { title: 'Main pour', detail: 'Pour remaining water slowly in circles.' },
      ],
    },
    {
      op: 'create_timer' as const,
      title: 'Brew Timer',
      seconds: 180,
    },
  ],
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

describe('API handlers (/api/agent, /api/health)', () => {
  it('returns 200 on valid /api/agent with mocked Gemini', async () => {
    const generateJson = vi
      .fn<GeminiClient['generateJson']>()
      .mockResolvedValueOnce(JSON.stringify(VALID_AGENT_RESPONSE));
    const service = createGeminiService({ client: { generateJson }, model: 'gemini-3.8-flash' });
    const handler = createAgentHandler({
      geminiService: service,
      rateLimiter: createInMemoryRateLimiter(),
    });

    const res = await handler(postRequest('http://localhost/api/agent', VALID_AGENT_REQUEST));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(VALID_AGENT_RESPONSE);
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
    const generateJson = vi
      .fn<GeminiClient['generateJson']>()
      .mockResolvedValue(JSON.stringify(VALID_AGENT_RESPONSE));
    const handler = createAgentHandler({
      geminiService: createGeminiService({ client: { generateJson }, model: 'gemini-3.8-flash' }),
      rateLimiter: createInMemoryRateLimiter({ burstLimit: 1, dailyLimit: 5 }),
      env: { APP_ORIGIN: 'https://auracontrol.example' },
    });

    // 1. Wrong method -> 405
    expect((await handler(new Request('http://localhost/api/agent', { method: 'GET' }))).status).toBe(405);

    // 2. Wrong content-type -> 415
    const wrongCt = await handler(
      new Request('http://localhost/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: '{}',
      }),
    );
    expect(wrongCt.status).toBe(415);

    // 3. Body > 8 KB -> 413
    const hugeBody = JSON.stringify({
      message: 'x'.repeat(9000),
      lang: 'en',
      context: { cards: [], focusedId: null, recentTurns: [] },
    });
    expect(
      (
        await handler(
          postRequest('http://localhost/api/agent', hugeBody, {
            Origin: 'https://auracontrol.example',
          }),
        )
      ).status,
    ).toBe(413);

    // 4. Origin mismatch -> 403
    expect(
      (
        await handler(
          postRequest('http://localhost/api/agent', VALID_AGENT_REQUEST, {
            Origin: 'https://evil.example',
          }),
        )
      ).status,
    ).toBe(403);

    // 5. Invalid zod input -> 400
    expect(
      (
        await handler(
          postRequest(
            'http://localhost/api/agent',
            { message: '', lang: 'fr', extra: true },
            { Origin: 'https://auracontrol.example' },
          ),
        )
      ).status,
    ).toBe(400);

    // 6. Rate limit after 1st request -> 429
    expect(
      (
        await handler(
          postRequest('http://localhost/api/agent', VALID_AGENT_REQUEST, {
            Origin: 'https://auracontrol.example',
          }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await handler(
          postRequest('http://localhost/api/agent', VALID_AGENT_REQUEST, {
            Origin: 'https://auracontrol.example',
          }),
        )
      ).status,
    ).toBe(429);
  });

  it('enforces daily rate limit cap and resets on UTC day rollover', () => {
    let now = Date.UTC(2026, 0, 1, 10, 0, 0);
    const limiter = createInMemoryRateLimiter({ burstLimit: 100, dailyLimit: 2 });

    expect(limiter.checkAndConsume('ip-1', now).allowed).toBe(true);
    expect(limiter.checkAndConsume('ip-1', now + 1000).allowed).toBe(true);
    expect(limiter.checkAndConsume('ip-1', now + 2000).allowed).toBe(false);

    now = Date.UTC(2026, 0, 2, 0, 1, 0);
    expect(limiter.checkAndConsume('ip-1', now).allowed).toBe(true);
  });

  it('performs one repair retry on invalid Gemini output and returns generic 502 on model error or repeated invalid output', async () => {
    const repairMock = vi
      .fn<GeminiClient['generateJson']>()
      .mockResolvedValueOnce('not json at all')
      .mockResolvedValueOnce(JSON.stringify(VALID_AGENT_RESPONSE));
    const repairHandler = createAgentHandler({
      geminiService: createGeminiService({ client: { generateJson: repairMock }, model: 'gemini-3.8-flash' }),
      rateLimiter: createInMemoryRateLimiter(),
    });
    const repairedRes = await repairHandler(postRequest('http://localhost/api/agent', VALID_AGENT_REQUEST));
    expect(repairedRes.status).toBe(200);
    expect(repairMock).toHaveBeenCalledTimes(2);

    const badBothMock = vi
      .fn<GeminiClient['generateJson']>()
      .mockResolvedValue(JSON.stringify({ say: 'Invalid op', actions: [{ op: 'bad_op' }] }));
    const badHandler = createAgentHandler({
      geminiService: createGeminiService({ client: { generateJson: badBothMock }, model: 'gemini-3.8-flash' }),
      rateLimiter: createInMemoryRateLimiter(),
    });
    expect((await badHandler(postRequest('http://localhost/api/agent', VALID_AGENT_REQUEST))).status).toBe(502);

    const failingMock = vi
      .fn<GeminiClient['generateJson']>()
      .mockRejectedValue(new Error('INTERNAL_KEY_XYZ_ERROR'));
    const failingHandler = createAgentHandler({
      geminiService: createGeminiService({ client: { generateJson: failingMock }, model: 'gemini-3.8-flash' }),
      rateLimiter: createInMemoryRateLimiter(),
    });
    const failRes = await failingHandler(postRequest('http://localhost/api/agent', VALID_AGENT_REQUEST));
    expect(failRes.status).toBe(502);
    expect(await failRes.text()).not.toContain('INTERNAL_KEY_XYZ_ERROR');
  });

  it('handles frontend apiClient success, error status, timeout, malformed JSON, and cancellation', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify(VALID_AGENT_RESPONSE), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const reply = await sendAgentMessage(VALID_AGENT_REQUEST);
    expect(reply.actions).toHaveLength(2);

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ ok: true, geminiConfigured: false, modelConfigured: true, appOriginConfigured: false }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const health = await fetchApiHealth();
    expect(health.ok).toBe(true);

    // 429 and 502 error mapping
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Too fast' }), { status: 429 }),
    );
    await expect(sendAgentMessage(VALID_AGENT_REQUEST)).rejects.toMatchObject({
      status: 429,
      message: expect.stringMatching(/rate limit/i),
    });

    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Down' }), { status: 502 }),
    );
    await expect(sendAgentMessage(VALID_AGENT_REQUEST)).rejects.toMatchObject({
      status: 502,
      message: expect.stringMatching(/Demo Mode/i),
    });

    // Server error JSON with custom message (400) and unreadable 200 JSON
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Bad fields' }), { status: 400 }),
    );
    await expect(sendAgentMessage(VALID_AGENT_REQUEST)).rejects.toMatchObject({
      status: 400,
      message: 'Bad fields',
    });

    fetchSpy.mockResolvedValueOnce(new Response('not json', { status: 200 }));
    await expect(sendAgentMessage(VALID_AGENT_REQUEST)).rejects.toMatchObject({
      message: expect.stringMatching(/unreadable/i),
    });

    // Invalid schema on 200
    fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ unexpected: true }), { status: 200 }));
    await expect(sendAgentMessage(VALID_AGENT_REQUEST)).rejects.toMatchObject({
      message: expect.stringMatching(/schema/i),
    });

    // Network failure
    fetchSpy.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(sendAgentMessage(VALID_AGENT_REQUEST)).rejects.toMatchObject({
      message: expect.stringMatching(/Network error/i),
    });

    // Client timeout branch
    fetchSpy.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );
    await expect(sendAgentMessage(VALID_AGENT_REQUEST, { timeoutMs: 10 })).rejects.toMatchObject({
      isTimeout: true,
    });

    // Caller cancel
    const controller = new AbortController();
    controller.abort();
    const cancelPromise = sendAgentMessage(VALID_AGENT_REQUEST, { signal: controller.signal });
    await expect(cancelPromise).rejects.toBeInstanceOf(ApiClientError);
    await expect(cancelPromise).rejects.toMatchObject({ isCancelled: true });

    fetchSpy.mockRestore();
  });

  it('covers missing Gemini config, malformed JSON, GET origin rejection, markdown fences, and bucket pruning', async () => {
    // Missing Gemini env -> 502
    const unconfiguredHandler = createAgentHandler({
      env: {},
      rateLimiter: createInMemoryRateLimiter(),
    });
    expect(
      (await unconfiguredHandler(postRequest('http://localhost/api/agent', VALID_AGENT_REQUEST))).status,
    ).toBe(502);

    // Malformed JSON body -> 400
    const configuredHandler = createAgentHandler({
      geminiService: createGeminiService({
        client: {
          generateJson: vi
            .fn<GeminiClient['generateJson']>()
            .mockResolvedValueOnce(`\`\`\`json\n${JSON.stringify(VALID_AGENT_RESPONSE)}\n\`\`\``),
        },
        model: 'gemini-3.8-flash',
      }),
      rateLimiter: createInMemoryRateLimiter(),
    });
    expect(
      (await configuredHandler(postRequest('http://localhost/api/agent', '{bad json'))).status,
    ).toBe(400);

    // Code-fenced response parses cleanly
    const fencedRes = await configuredHandler(
      postRequest('http://localhost/api/agent', VALID_AGENT_REQUEST),
    );
    expect(fencedRes.status).toBe(200);

    // GET /api/health rejects mismatched Origin when APP_ORIGIN is set
    const healthHandler = createHealthHandler({
      env: { APP_ORIGIN: 'https://app.example' },
      rateLimiter: createInMemoryRateLimiter(),
    });
    const badHealth = await healthHandler(
      new Request('http://localhost/api/health', {
        method: 'GET',
        headers: { Origin: 'https://evil.example' },
      }),
    );
    expect(badHealth.status).toBe(403);

    // Rate limiter prunes stale day/window buckets when pruneThreshold is reached
    const limiter = createInMemoryRateLimiter({
      burstWindowMs: 1000,
      burstLimit: 2,
      dailyLimit: 5,
      pruneThreshold: 2,
    });
    const day1 = Date.UTC(2026, 0, 1, 12, 0, 0);
    expect(limiter.checkAndConsume('stale-a', day1).allowed).toBe(true);
    expect(limiter.checkAndConsume('stale-b', day1).allowed).toBe(true);

    const day2 = Date.UTC(2026, 0, 2, 12, 0, 0);
    expect(limiter.checkAndConsume('fresh-c', day2).allowed).toBe(true);
    // Burst Retry-After branch
    expect(limiter.checkAndConsume('fresh-c', day2 + 10).allowed).toBe(true);
    const blockedBurst = limiter.checkAndConsume('fresh-c', day2 + 20);
    expect(blockedBurst.allowed).toBe(false);
    expect(blockedBurst.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });
});
