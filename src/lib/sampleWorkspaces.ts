import { WorkspaceSchema, type Workspace } from './schemas';

const RAW_SAMPLES: Workspace[] = [
  {
    id: 'demo-cooking-pasta',
    title: 'Weeknight Garlic-Herb Pasta & Broccoli',
    goal: 'Cook a balanced one-skillet garlic-herb pasta with crisp roasted broccoli in under 25 minutes.',
    category: 'cooking',
    isDemo: true,
    steps: [
      {
        id: 'cook-1',
        title: 'Boil salted water and prep garlic',
        detail:
          'Fill a medium pot with water, add 1 tablespoon kosher salt, and bring to a boil over high heat. Smash and thinly slice 4 cloves of garlic and cut 1 head of broccoli into bite-size florets.',
        durationSeconds: 300,
      },
      {
        id: 'cook-2',
        title: 'Cook pasta until two minutes shy of al dente',
        detail:
          'Add 250g spaghetti or linguine to the boiling water. Stir immediately so strands do not stick, then boil for about 6 minutes until still slightly firm in the center.',
        durationSeconds: 360,
      },
      {
        id: 'cook-3',
        title: 'Saute garlic, chili flakes, and broccoli',
        detail:
          'Warm 3 tablespoons olive oil in a wide skillet over medium-low heat. Add sliced garlic and a pinch of red pepper flakes for 60 seconds until fragrant, then toss in the broccoli with a pinch of salt.',
        durationSeconds: 240,
      },
      {
        id: 'cook-4',
        title: 'Reserve pasta water and combine in skillet',
        detail:
          'Scoop 1 cup of starchy pasta cooking water before draining. Transfer the pasta directly into the skillet with half a cup of pasta water and toss over medium heat until glossy.',
        durationSeconds: 120,
      },
      {
        id: 'cook-5',
        title: 'Finish with lemon, herbs, and parmesan',
        detail:
          'Remove the skillet from heat. Fold in grated parmesan, chopped parsley, black pepper, and fresh lemon zest. Taste and adjust salt before serving.',
        durationSeconds: 90,
      },
    ],
  },
  {
    id: 'demo-study-recall',
    title: 'Active Recall & Pomodoro Study Sprint',
    goal: 'Master a challenging chapter using focused reading, closed-book recall, and error-focused review.',
    category: 'study',
    isDemo: true,
    steps: [
      {
        id: 'study-1',
        title: 'Define one measurable target for this session',
        detail:
          'Write down 3 specific questions or concepts you must be able to explain from memory before opening your textbook or lecture slides.',
        durationSeconds: 180,
      },
      {
        id: 'study-2',
        title: 'Run a 15-minute distraction-free reading sprint',
        detail:
          'Silence notifications and read only the core section. Note key terms in the margin without copying full sentences verbatim.',
        durationSeconds: 900,
      },
      {
        id: 'study-3',
        title: 'Close materials and perform a brain dump',
        detail:
          'Put away your notes and speak or write everything you remember about the 3 target questions. Leave blanks wherever your recall feels fuzzy.',
        durationSeconds: 300,
      },
      {
        id: 'study-4',
        title: 'Verify gaps and write one concrete example',
        detail:
          'Reopen the source only to fill the blanks you missed. Create one practical example or counterexample for each weak point.',
        durationSeconds: 240,
      },
    ],
  },
  {
    id: 'demo-repair-faucet',
    title: 'Fix a Dripping Compression Kitchen Faucet',
    goal: 'Safely replace a worn rubber seat washer on a dripping compression faucet handle.',
    category: 'repair',
    isDemo: true,
    steps: [
      {
        id: 'repair-1',
        title: 'Shut off the under-sink water supply valves',
        detail:
          'Turn both the hot and cold shutoff valves clockwise until snug. Place a small towel and shallow bowl under the supply lines to catch residual drips.',
        durationSeconds: 120,
      },
      {
        id: 'repair-2',
        title: 'Open the faucet to drain remaining pressure',
        detail:
          'Turn the faucet handles fully open to confirm water flow stops completely, and plug the sink drain with a stopper or cloth so small screws cannot fall down the pipe.',
        durationSeconds: 60,
      },
      {
        id: 'repair-3',
        title: 'Remove the handle cap and stem assembly',
        detail:
          'Pry off the decorative cap gently with a flathead screwdriver, remove the handle screw, lift off the handle, and unscrew the packing nut with an adjustable wrench.',
        durationSeconds: 240,
      },
      {
        id: 'repair-4',
        title: 'Swap the worn rubber washer',
        detail:
          'Inspect the bottom of the valve stem. Unscrew the brass bibb screw, replace the flattened rubber washer with an exact-size match, and tighten the screw snugly.',
        durationSeconds: 180,
      },
      {
        id: 'repair-5',
        title: 'Reassemble, restore supply, and leak-check',
        detail:
          'Thread the stem and packing nut back in without over-torquing, reinstall the handle, slowly reopen the shutoff valves, and inspect around the base for 60 seconds.',
        durationSeconds: 180,
      },
    ],
  },
];

export const SAMPLE_WORKSPACES: readonly Workspace[] = RAW_SAMPLES.map((sample) =>
  WorkspaceSchema.parse(sample),
);
