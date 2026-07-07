import { describe, expect, it, vi } from 'vitest';
import type { FocalboardClient } from '../src/focalboard/client.js';
import { fetchCardImages, getCardWithContent } from '../src/tools/cards.js';
import { board, makeCard, makeContentBlock } from './fixtures.js';

function fakeClient(overrides: {
  card?: ReturnType<typeof makeCard>;
  blocks?: ReturnType<typeof makeContentBlock>[];
  downloadFile?: (teamId: string, boardId: string, fileId: string) => Promise<{ data: Buffer; mimeType: string }>;
}): FocalboardClient {
  return {
    getCard: vi.fn().mockResolvedValue(overrides.card ?? makeCard()),
    getBoard: vi.fn().mockResolvedValue(board),
    listContentBlocks: vi.fn().mockResolvedValue(overrides.blocks ?? []),
    downloadFile: vi.fn(overrides.downloadFile ?? (() => Promise.reject(new Error('unexpected download')))),
  } as unknown as FocalboardClient;
}

describe('getCardWithContent', () => {
  it('includes card-body text blocks, not just comments and checklist items', async () => {
    // This is the exact bug found live: get_card only surfaced comment/checkbox blocks and
    // silently dropped the card's actual body text, which is stored as a separate 'text' block.
    const textBlock = makeContentBlock({ id: 'block-text', type: 'text', title: 'Some written content' });
    const card = makeCard({ contentOrder: ['block-text'] });
    const client = fakeClient({ card, blocks: [textBlock] });

    const result = await getCardWithContent(client, card.id);

    expect(result.summary.content).toEqual([{ id: 'block-text', type: 'text', text: 'Some written content' }]);
  });

  it('partitions comments, checklist items, and other content blocks by type', async () => {
    const comment = makeContentBlock({ id: 'block-comment', type: 'comment', title: 'nice work' });
    const checklistItem = makeContentBlock({
      id: 'block-checkbox',
      type: 'checkbox',
      title: 'do the thing',
      fields: { value: true },
    });
    const textBlock = makeContentBlock({ id: 'block-text', type: 'text', title: 'body text' });
    const card = makeCard({ contentOrder: ['block-text', 'block-checkbox'] });
    const client = fakeClient({ card, blocks: [comment, checklistItem, textBlock] });

    const result = await getCardWithContent(client, card.id);

    expect(result.summary.comments).toHaveLength(1);
    expect(result.summary.comments[0]).toMatchObject({ id: 'block-comment', text: 'nice work' });
    expect(result.summary.checklist).toEqual([{ id: 'block-checkbox', text: 'do the thing', checked: true }]);
    expect(result.summary.content).toEqual([{ id: 'block-text', type: 'text', text: 'body text' }]);
  });

  it('orders content and checklist blocks by the card contentOrder', async () => {
    const first = makeContentBlock({ id: 'block-a', type: 'text', title: 'first' });
    const second = makeContentBlock({ id: 'block-b', type: 'text', title: 'second' });
    const card = makeCard({ contentOrder: ['block-b', 'block-a'] });
    const client = fakeClient({ card, blocks: [first, second] });

    const result = await getCardWithContent(client, card.id);

    expect(result.summary.content.map((c) => c.id)).toEqual(['block-b', 'block-a']);
  });

  it('exposes the raw board and blocks alongside the summary, for image extraction', async () => {
    const card = makeCard();
    const client = fakeClient({ card, blocks: [] });

    const result = await getCardWithContent(client, card.id);

    expect(result.board).toEqual(board);
    expect(result.blocks).toEqual([]);
  });
});

describe('fetchCardImages', () => {
  it('downloads image blocks and returns them as base64 MCP image content', async () => {
    // This is the bug reported live: image attachments were silently dropped -- get_card never
    // fetched the actual file, so the model never saw them.
    const imageBlock = makeContentBlock({ id: 'block-image', type: 'image', fields: { fileId: 'file-123.png' } });
    const client = fakeClient({
      downloadFile: (teamId, boardId, fileId) => {
        expect(teamId).toBe(board.teamId);
        expect(boardId).toBe(board.id);
        expect(fileId).toBe('file-123.png');
        return Promise.resolve({ data: Buffer.from('fake-image-bytes'), mimeType: 'image/png' });
      },
    });

    const images = await fetchCardImages(client, board, [imageBlock]);

    expect(images).toEqual([
      { type: 'image', data: Buffer.from('fake-image-bytes').toString('base64'), mimeType: 'image/png' },
    ]);
  });

  it('derives the mimeType from the file extension when Focalboard reports a generic one', async () => {
    // Confirmed live: Focalboard's file endpoint returns application/octet-stream for every real
    // .png attachment tested, which MCP clients won't render as an image without a real mimeType.
    const imageBlock = makeContentBlock({ id: 'block-image', type: 'image', fields: { fileId: 'photo.png' } });
    const client = fakeClient({
      downloadFile: () => Promise.resolve({ data: Buffer.from('bytes'), mimeType: 'application/octet-stream' }),
    });

    const images = await fetchCardImages(client, board, [imageBlock]);

    expect(images[0]?.mimeType).toBe('image/png');
  });

  it('ignores non-image blocks', async () => {
    const textBlock = makeContentBlock({ id: 'block-text', type: 'text', title: 'hi' });
    const client = fakeClient({});

    const images = await fetchCardImages(client, board, [textBlock]);

    expect(images).toEqual([]);
  });

  it('skips an image block without a fileId instead of throwing', async () => {
    const brokenImageBlock = makeContentBlock({ id: 'block-image', type: 'image', fields: {} });
    const client = fakeClient({});

    const images = await fetchCardImages(client, board, [brokenImageBlock]);

    expect(images).toEqual([]);
  });

  it('skips an image that fails to download instead of failing the whole card', async () => {
    const imageBlock = makeContentBlock({ id: 'block-image', type: 'image', fields: { fileId: 'gone.png' } });
    const client = fakeClient({ downloadFile: () => Promise.reject(new Error('404')) });

    const images = await fetchCardImages(client, board, [imageBlock]);

    expect(images).toEqual([]);
  });
});
