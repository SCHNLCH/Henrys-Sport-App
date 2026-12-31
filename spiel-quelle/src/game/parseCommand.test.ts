import { describe, expect, it } from 'vitest';
import { parseCommand } from './parseCommand';

describe('parseCommand', () => {
  it('Koffer verlangen', () => {
    expect(parseCommand('Koffer 2', 'deal')).toEqual({ type: 'case', number: 2 });
    expect(parseCommand('Ich möchte Koffer 2', 'deal')).toEqual({ type: 'case', number: 2 });
    expect(parseCommand('ich nehme koffer drei', 'deal')).toEqual({ type: 'case', number: 3 });
    expect(parseCommand('Koffer Nr. 5!', 'deal')).toEqual({ type: 'case', number: 5 });
    expect(parseCommand('4', 'deal')).toEqual({ type: 'case', number: 4 });
  });
  it('bieten', () => {
    expect(parseCommand('5', 'points')).toEqual({ type: 'bid', amount: 5 });
    expect(parseCommand('Ich biete 5', 'points')).toEqual({ type: 'bid', amount: 5 });
    expect(parseCommand('biete 12 €', 'points')).toEqual({ type: 'bid', amount: 12 });
    expect(parseCommand('6€', 'points')).toEqual({ type: 'bid', amount: 6 });
    expect(parseCommand('ich biete sieben', 'points')).toEqual({ type: 'bid', amount: 7 });
  });
  it('passen', () => {
    expect(parseCommand('Kannst du haben', 'points')).toEqual({ type: 'pass' });
    expect(parseCommand('kannst du gerne haben!', 'points')).toEqual({ type: 'pass' });
    expect(parseCommand('passe', 'points')).toEqual({ type: 'pass' });
    expect(parseCommand('Ich passe.', 'points')).toEqual({ type: 'pass' });
  });
  it('Deal / No Deal', () => {
    expect(parseCommand('Deal', 'deal')).toEqual({ type: 'deal' });
    expect(parseCommand('No Deal', 'deal')).toEqual({ type: 'nodeal' });
    expect(parseCommand('kein Deal!', 'deal')).toEqual({ type: 'nodeal' });
    expect(parseCommand('Deal!', 'deal')).toEqual({ type: 'deal' });
  });
  it('Nehmen / Tauschen', () => {
    expect(parseCommand('Nehmen', 'deal')).toEqual({ type: 'deal' });
    expect(parseCommand('Tauschen!', 'deal')).toEqual({ type: 'nodeal' });
  });
  it('unbekannt', () => {
    expect(parseCommand('hallo', 'deal').type).toBe('unknown');
    expect(parseCommand('   ', 'points').type).toBe('unknown');
  });
});
