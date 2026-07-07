import { describe, expect, it } from 'vitest';
import { closestMatch, suggestionSuffix } from '../src/util/fuzzy.js';

describe('closestMatch', () => {
  it('finds a one-character typo', () => {
    expect(closestMatch('Statuss', ['Status', 'Tags', 'Notes'])).toBe('Status');
  });

  it('is case-insensitive', () => {
    expect(closestMatch('done', ['Done', 'Todo', 'Doing'])).toBe('Done');
  });

  it('returns undefined when nothing is close enough', () => {
    expect(closestMatch('xyz123', ['Status', 'Tags', 'Notes'])).toBeUndefined();
  });

  it('returns undefined for an empty candidate list', () => {
    expect(closestMatch('Status', [])).toBeUndefined();
  });
});

describe('suggestionSuffix', () => {
  it('formats a suggestion when a close match exists', () => {
    expect(suggestionSuffix('Statuss', ['Status'])).toBe(' Did you mean "Status"?');
  });

  it('is empty when no close match exists', () => {
    expect(suggestionSuffix('xyz123', ['Status'])).toBe('');
  });
});
