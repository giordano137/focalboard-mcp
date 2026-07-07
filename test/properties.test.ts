import { describe, expect, it } from 'vitest';
import { humanizeCardProperties, resolvePropertyInput } from '../src/focalboard/properties.js';
import { board, makeCard } from './fixtures.js';

describe('resolvePropertyInput', () => {
  it('resolves a select property by name and label to property id and option id', () => {
    const resolved = resolvePropertyInput(board, { Status: 'Done' });
    expect(resolved).toEqual({ 'prop-status': 'opt-done' });
  });

  it('matches property names and option labels case-insensitively', () => {
    const resolved = resolvePropertyInput(board, { status: 'done' });
    expect(resolved).toEqual({ 'prop-status': 'opt-done' });
  });

  it('resolves a multiSelect property to an array of option ids', () => {
    const resolved = resolvePropertyInput(board, { Tags: ['Backend', 'Frontend'] });
    expect(resolved).toEqual({ 'prop-tags': ['opt-backend', 'opt-frontend'] });
  });

  it('accepts a single string for a multiSelect property', () => {
    const resolved = resolvePropertyInput(board, { Tags: 'Backend' });
    expect(resolved).toEqual({ 'prop-tags': ['opt-backend'] });
  });

  it('passes text properties through unchanged, keyed by id', () => {
    const resolved = resolvePropertyInput(board, { Notes: 'hello' });
    expect(resolved).toEqual({ 'prop-notes': 'hello' });
  });

  it('also accepts a property id directly instead of a name', () => {
    const resolved = resolvePropertyInput(board, { 'prop-status': 'Done' });
    expect(resolved).toEqual({ 'prop-status': 'opt-done' });
  });

  it('throws a descriptive error for an unknown property', () => {
    expect(() => resolvePropertyInput(board, { Priority: 'High' })).toThrow(/Unknown property "Priority"/);
  });

  it('throws a descriptive error for an unknown select option', () => {
    expect(() => resolvePropertyInput(board, { Status: 'Blocked' })).toThrow(/Unknown option "Blocked"/);
  });

  it('throws a descriptive error for an unknown multiSelect option', () => {
    expect(() => resolvePropertyInput(board, { Tags: ['Nope'] })).toThrow(/Unknown option "Nope"/);
  });

  it('suggests the closest property name on a typo', () => {
    expect(() => resolvePropertyInput(board, { Statuss: 'Done' })).toThrow(/Did you mean "Status"\?/);
  });

  it('suggests the closest option label on a typo', () => {
    expect(() => resolvePropertyInput(board, { Status: 'Don' })).toThrow(/Did you mean "Done"\?/);
  });

  it('does not suggest anything for a wildly different property name', () => {
    expect(() => resolvePropertyInput(board, { xyz123: 'val' })).not.toThrow(/Did you mean/);
  });
});

describe('humanizeCardProperties', () => {
  it('resolves select and multiSelect option ids back to their labels', () => {
    const card = makeCard();
    expect(humanizeCardProperties(board, card)).toEqual({
      Status: 'Doing',
      Tags: ['Backend'],
      Notes: 'first draft',
    });
  });

  it('falls back to the raw id if an option was removed from the board', () => {
    const card = makeCard({ properties: { 'prop-status': 'opt-archived' } });
    expect(humanizeCardProperties(board, card)).toEqual({ Status: 'opt-archived' });
  });

  it('omits properties that are not set on the card', () => {
    const card = makeCard({ properties: {} });
    expect(humanizeCardProperties(board, card)).toEqual({});
  });
});
