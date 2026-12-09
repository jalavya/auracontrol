import { describe, expect, it } from 'vitest';
import { parseVoiceCommand } from '../src/lib/commandParser';

describe('commandParser', () => {
  it('parses all English commands with normalization and punctuation tolerance', () => {
    expect(parseVoiceCommand('  Next! ')).toEqual({ type: 'NEXT' });
    expect(parseVoiceCommand('previous, please')).toEqual({ type: 'PREV' });
    expect(parseVoiceCommand('go BACK')).toEqual({ type: 'PREV' });
    expect(parseVoiceCommand('Done.')).toEqual({ type: 'DONE' });
    expect(parseVoiceCommand('undo!')).toEqual({ type: 'UNDO' });
    expect(parseVoiceCommand('Read Step')).toEqual({ type: 'READ' });
    expect(parseVoiceCommand('explain')).toEqual({ type: 'ASK_AI', mode: 'explain' });
    expect(parseVoiceCommand('summarize')).toEqual({ type: 'ASK_AI', mode: 'summarize' });
    expect(parseVoiceCommand('lock gestures')).toEqual({ type: 'LOCK_TOGGLE' });
    expect(parseVoiceCommand('unlock gestures')).toEqual({ type: 'LOCK_TOGGLE' });
    expect(parseVoiceCommand('stop listening')).toEqual({ type: 'LISTEN_TOGGLE' });
    expect(parseVoiceCommand('yes')).toEqual({ type: 'CONFIRM' });
    expect(parseVoiceCommand('no')).toEqual({ type: 'CANCEL' });
  });

  it('parses Hindi Roman and Devanagari commands', () => {
    expect(parseVoiceCommand('agla')).toEqual({ type: 'NEXT' });
    expect(parseVoiceCommand('अगला।')).toEqual({ type: 'NEXT' });
    expect(parseVoiceCommand('pichla')).toEqual({ type: 'PREV' });
    expect(parseVoiceCommand('पिछला')).toEqual({ type: 'PREV' });
    expect(parseVoiceCommand('ho gaya!')).toEqual({ type: 'DONE' });
    expect(parseVoiceCommand('हो गया')).toEqual({ type: 'DONE' });
    expect(parseVoiceCommand('wapas')).toEqual({ type: 'UNDO' });
    expect(parseVoiceCommand('वापस')).toEqual({ type: 'UNDO' });
    expect(parseVoiceCommand('samjhao')).toEqual({ type: 'ASK_AI', mode: 'explain' });
    expect(parseVoiceCommand('समझाओ')).toEqual({ type: 'ASK_AI', mode: 'explain' });
    expect(parseVoiceCommand('haan')).toEqual({ type: 'CONFIRM' });
    expect(parseVoiceCommand('हाँ')).toEqual({ type: 'CONFIRM' });
    expect(parseVoiceCommand('nahi')).toEqual({ type: 'CANCEL' });
    expect(parseVoiceCommand('नहीं')).toEqual({ type: 'CANCEL' });
  });

  it('enforces whole-word matching, omits spoken listen command, and never throws', () => {
    expect(parseVoiceCommand('nextdoor')).toBeNull();
    expect(parseVoiceCommand('unknown')).toBeNull();
    expect(parseVoiceCommand('listen')).toBeNull();
    expect(parseVoiceCommand('start listening')).toBeNull();
    expect(parseVoiceCommand('')).toBeNull();
    expect(parseVoiceCommand(null)).toBeNull();
    expect(parseVoiceCommand(42)).toBeNull();
    expect(parseVoiceCommand({})).toBeNull();
  });
});
