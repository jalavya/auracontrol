import type { Action } from './actions';

interface PhraseRule {
  tokens: readonly string[];
  action: Action;
}

const PHRASE_RULES: readonly PhraseRule[] = [
  // Multi-word English commands
  { tokens: ['read', 'step'], action: { type: 'READ' } },
  { tokens: ['lock', 'gestures'], action: { type: 'LOCK_TOGGLE' } },
  { tokens: ['unlock', 'gestures'], action: { type: 'LOCK_TOGGLE' } },
  { tokens: ['stop', 'listening'], action: { type: 'LISTEN_TOGGLE' } },

  // Multi-word Hindi commands (Roman & Devanagari)
  { tokens: ['ho', 'gaya'], action: { type: 'DONE' } },
  { tokens: ['हो', 'गया'], action: { type: 'DONE' } },

  // Single-word English commands
  { tokens: ['next'], action: { type: 'NEXT' } },
  { tokens: ['previous'], action: { type: 'PREV' } },
  { tokens: ['back'], action: { type: 'PREV' } },
  { tokens: ['done'], action: { type: 'DONE' } },
  { tokens: ['undo'], action: { type: 'UNDO' } },
  { tokens: ['explain'], action: { type: 'ASK_AI', mode: 'explain' } },
  { tokens: ['summarize'], action: { type: 'ASK_AI', mode: 'summarize' } },
  { tokens: ['yes'], action: { type: 'CONFIRM' } },
  { tokens: ['no'], action: { type: 'CANCEL' } },

  // Single-word Hindi commands (Roman & Devanagari)
  { tokens: ['agla'], action: { type: 'NEXT' } },
  { tokens: ['अगला'], action: { type: 'NEXT' } },
  { tokens: ['pichla'], action: { type: 'PREV' } },
  { tokens: ['पिछला'], action: { type: 'PREV' } },
  { tokens: ['wapas'], action: { type: 'UNDO' } },
  { tokens: ['वापस'], action: { type: 'UNDO' } },
  { tokens: ['samjhao'], action: { type: 'ASK_AI', mode: 'explain' } },
  { tokens: ['समझाओ'], action: { type: 'ASK_AI', mode: 'explain' } },
  { tokens: ['haan'], action: { type: 'CONFIRM' } },
  { tokens: ['हाँ'], action: { type: 'CONFIRM' } },
  { tokens: ['हां'], action: { type: 'CONFIRM' } },
  { tokens: ['nahi'], action: { type: 'CANCEL' } },
  { tokens: ['नहीं'], action: { type: 'CANCEL' } },
  { tokens: ['नही'], action: { type: 'CANCEL' } },
];

export function normalizeSpeechTranscript(transcript: string): string {
  return transcript
    .normalize('NFC')
    .toLowerCase()
    .replace(/[.,!?;:'"()[\]{}।॥/\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokensMatchAt(haystack: readonly string[], startIndex: number, needle: readonly string[]): boolean {
  for (let i = 0; i < needle.length; i += 1) {
    if (haystack[startIndex + i] !== needle[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Normalised whole-word voice command parser.
 * Supports English and Hindi (Roman + Devanagari) and never throws.
 * Intentionally has no spoken "start listening" command; "stop listening" turns the mic off.
 */
export function parseVoiceCommand(transcript: unknown): Action | null {
  try {
    if (typeof transcript !== 'string') {
      return null;
    }

    const normalized = normalizeSpeechTranscript(transcript);
    if (!normalized) {
      return null;
    }

    const words = normalized.split(' ');
    for (const rule of PHRASE_RULES) {
      if (words.length < rule.tokens.length) {
        continue;
      }
      const limit = words.length - rule.tokens.length;
      for (let i = 0; i <= limit; i += 1) {
        if (tokensMatchAt(words, i, rule.tokens)) {
          return rule.action;
        }
      }
    }

    return null;
  } catch {
    return null;
  }
}
