import { AgentResponseSchema, type AgentResponse } from './agentSchema';

export type DemoScenarioId = 'cooking' | 'study' | 'repair';

export interface DemoScenario {
  id: DemoScenarioId;
  label: string;
  prompt: string;
  response: AgentResponse;
}

export const DEMO_SCENARIOS: readonly DemoScenario[] = [
  {
    id: 'cooking',
    label: 'Cooking Demo',
    prompt: 'Guide me through making garlic-herb pasta with a timer and prep list.',
    response: AgentResponseSchema.parse({
      say: 'Demo Mode: Created a 4-step Garlic-Herb Pasta guide, an ingredient checklist, and an 8-minute pasta timer.',
      actions: [
        {
          op: 'create_steps',
          title: 'Garlic-Herb Skillet Pasta',
          steps: [
            {
              title: 'Boil salted water & slice garlic',
              detail: 'Bring a pot of salted water to a boil while thinly slicing 4 cloves of garlic.',
              durationMin: 4,
            },
            {
              title: 'Cook pasta shy of al dente',
              detail: 'Boil 250g spaghetti for 8 minutes, stirring once early so strands stay separate.',
              durationMin: 8,
            },
            {
              title: 'Bloom garlic in olive oil',
              detail: 'Warm 3 tbsp olive oil over medium-low heat and saute garlic with chili flakes for 60 seconds.',
              durationMin: 2,
            },
            {
              title: 'Toss with pasta water & herbs',
              detail: 'Combine pasta with 1/2 cup starchy water, lemon zest, parsley, and parmesan.',
              durationMin: 2,
            },
          ],
        },
        {
          op: 'create_checklist',
          title: 'Pasta Prep Checklist',
          items: [
            '250g spaghetti or linguine',
            '4 cloves garlic, thinly sliced',
            '3 tbsp olive oil & chili flakes',
            'Fresh parsley, lemon zest, parmesan',
          ],
        },
        {
          op: 'create_timer',
          title: 'Pasta Boil Timer',
          seconds: 480,
        },
      ],
    }),
  },
  {
    id: 'study',
    label: 'Study Demo',
    prompt: 'Set up an active recall study sprint with a 15-minute focus timer.',
    response: AgentResponseSchema.parse({
      say: 'Demo Mode: Ready for an Active Recall sprint with a 4-step plan and 15-minute focus timer.',
      actions: [
        {
          op: 'create_steps',
          title: 'Active Recall Study Sprint',
          steps: [
            {
              title: 'Write 3 target questions',
              detail: 'List three specific concepts you want to explain from memory before reading.',
              durationMin: 3,
            },
            {
              title: 'Focused reading sprint',
              detail: 'Silence notifications and read one section while noting only key terms.',
              durationMin: 15,
            },
            {
              title: 'Closed-book brain dump',
              detail: 'Close your notes and recall everything you remember aloud or on paper.',
              durationMin: 5,
            },
            {
              title: 'Check gaps with an example',
              detail: 'Reopen materials only for missed items and invent one concrete example.',
              durationMin: 4,
            },
          ],
        },
        {
          op: 'create_timer',
          title: 'Focus Sprint Timer',
          seconds: 900,
        },
      ],
    }),
  },
  {
    id: 'repair',
    label: 'Repair Demo',
    prompt: 'Help me safely replace a dripping compression faucet washer.',
    response: AgentResponseSchema.parse({
      say: 'Demo Mode: Created a faucet washer repair guide with safety reminders. Shut off water valves before disassembling.',
      actions: [
        {
          op: 'create_steps',
          title: 'Fix Dripping Compression Faucet',
          steps: [
            {
              title: 'Shut off under-sink water valves',
              detail: 'Turn hot and cold shutoff valves clockwise until snug and place a towel underneath.',
              durationMin: 2,
            },
            {
              title: 'Drain pressure & plug sink drain',
              detail: 'Open handles to confirm flow stops and cover the drain so small screws do not fall in.',
              durationMin: 1,
            },
            {
              title: 'Remove handle and packing nut',
              detail: 'Pry off the cap gently, unscrew the handle screw, and loosen the packing nut.',
              durationMin: 4,
            },
            {
              title: 'Replace worn rubber washer',
              detail: 'Swap the flattened seat washer with an exact match, reassemble, and check for leaks.',
              durationMin: 3,
            },
          ],
        },
        {
          op: 'create_note',
          title: 'Repair Safety Reminder',
          body: 'Verify water supply valves are completely shut off and cover the sink drain before removing any screws. Do not over-tighten the brass packing nut.',
        },
      ],
    }),
  },
];

const FALLBACK_SAY_PREVIEW_MAX_CHARS = 80;
const FALLBACK_BODY_PREVIEW_MAX_CHARS = 220;

const SCENARIO_KEYWORDS: ReadonlyArray<{
  id: DemoScenarioId;
  keywords: readonly string[];
}> = [
  { id: 'study', keywords: ['study', 'recall', 'exam', 'read'] },
  { id: 'repair', keywords: ['fix', 'repair', 'faucet', 'leak'] },
  { id: 'cooking', keywords: ['cook', 'pasta', 'recipe', 'tea'] },
];

export function matchDemoResponse(message: string): AgentResponse {
  const lower = message.toLowerCase();
  const matchedRule = SCENARIO_KEYWORDS.find((rule) =>
    rule.keywords.some((keyword) => lower.includes(keyword)),
  );
  if (matchedRule) {
    const scenario = DEMO_SCENARIOS.find((item) => item.id === matchedRule.id);
    if (scenario) {
      return scenario.response;
    }
  }

  return AgentResponseSchema.parse({
    say: `Demo Mode: Here is a structured note and starter checklist for "${message.slice(0, FALLBACK_SAY_PREVIEW_MAX_CHARS)}". Connect GEMINI_API_KEY on the server for live AI plans.`,
    actions: [
      {
        op: 'create_note',
        title: 'Demo Mode Reply',
        body: `Offline Demo Mode received: "${message.slice(0, FALLBACK_BODY_PREVIEW_MAX_CHARS)}". Pick Cooking, Study, or Repair Demo, or configure GEMINI_API_KEY in Vercel for live responses.`,
      },
      {
        op: 'create_checklist',
        title: 'Quick Action Checklist',
        items: [
          'Define the immediate next physical action',
          'Set a timer or ask a follow-up question',
          'Mark items done hands-free via voice or Thumb Up',
        ],
      },
    ],
  });
}
