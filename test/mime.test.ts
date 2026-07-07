import { describe, expect, it } from 'vitest';
import { mimeTypeFromFilename } from '../src/util/mime.js';

describe('mimeTypeFromFilename', () => {
  it.each([
    ['photo.png', 'image/png'],
    ['photo.PNG', 'image/png'],
    ['photo.jpg', 'image/jpeg'],
    ['photo.jpeg', 'image/jpeg'],
    ['photo.gif', 'image/gif'],
    ['photo.webp', 'image/webp'],
    ['icon.svg', 'image/svg+xml'],
  ])('maps %s to %s', (filename, expected) => {
    expect(mimeTypeFromFilename(filename)).toBe(expected);
  });

  it('returns undefined for an unknown extension', () => {
    expect(mimeTypeFromFilename('document.pdf')).toBeUndefined();
  });

  it('returns undefined for a filename without an extension', () => {
    expect(mimeTypeFromFilename('noextension')).toBeUndefined();
  });
});
