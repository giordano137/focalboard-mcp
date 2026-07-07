import { suggestionSuffix } from '../util/fuzzy.js';
import type { Board, Card, PropertyOption, PropertyTemplate } from './types.js';

function findProperty(board: Board, nameOrId: string): PropertyTemplate | undefined {
  return board.cardProperties.find(
    (property) => property.id === nameOrId || property.name.toLowerCase() === nameOrId.toLowerCase(),
  );
}

function findOption(property: PropertyTemplate, valueOrId: string): PropertyOption | undefined {
  return property.options?.find(
    (option) => option.id === valueOrId || option.value.toLowerCase() === valueOrId.toLowerCase(),
  );
}

function unknownPropertyError(board: Board, key: string): Error {
  const names = board.cardProperties.map((p) => p.name);
  const available = names.join(', ') || '(none)';
  return new Error(
    `Unknown property "${key}" on board "${board.title}". Available properties: ${available}.${suggestionSuffix(key, names)}`,
  );
}

function unknownOptionError(property: PropertyTemplate, value: string): Error {
  const values = (property.options ?? []).map((o) => o.value);
  const available = values.join(', ') || '(none)';
  return new Error(
    `Unknown option "${value}" for property "${property.name}". Available options: ${available}.${suggestionSuffix(value, values)}`,
  );
}

/**
 * Resolves human-friendly input (property names, option labels) into the
 * property-id/option-id shape the Focalboard API expects.
 */
export function resolvePropertyInput(
  board: Board,
  input: Record<string, string | string[]>,
): Record<string, unknown> {
  const resolved: Record<string, unknown> = {};

  for (const [key, rawValue] of Object.entries(input)) {
    const property = findProperty(board, key);
    if (!property) {
      throw unknownPropertyError(board, key);
    }

    if (property.type === 'select') {
      const value = Array.isArray(rawValue) ? rawValue[0] : rawValue;
      const option = value ? findOption(property, value) : undefined;
      if (!option) {
        throw unknownOptionError(property, String(value));
      }
      resolved[property.id] = option.id;
    } else if (property.type === 'multiSelect') {
      const values = Array.isArray(rawValue) ? rawValue : [rawValue];
      resolved[property.id] = values.map((value) => {
        const option = findOption(property, value);
        if (!option) {
          throw unknownOptionError(property, value);
        }
        return option.id;
      });
    } else {
      resolved[property.id] = Array.isArray(rawValue) ? rawValue.join(', ') : rawValue;
    }
  }

  return resolved;
}

/**
 * Turns a card's id-keyed property values into name-keyed, label-resolved
 * values so callers don't need to know Focalboard's internal ids.
 */
export function humanizeCardProperties(board: Board, card: Card): Record<string, unknown> {
  const raw = card.properties;
  const humanized: Record<string, unknown> = {};

  for (const property of board.cardProperties) {
    const value = raw[property.id];
    if (value === undefined) continue;

    if (property.type === 'select' && typeof value === 'string') {
      const option = property.options?.find((o) => o.id === value);
      humanized[property.name] = option?.value ?? value;
    } else if (property.type === 'multiSelect' && Array.isArray(value)) {
      humanized[property.name] = (value as unknown[]).map(
        (id) => property.options?.find((o) => o.id === id)?.value ?? id,
      );
    } else {
      humanized[property.name] = value;
    }
  }

  return humanized;
}
