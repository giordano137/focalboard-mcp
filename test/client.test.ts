import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../src/config.js';
import { FocalboardClient } from '../src/focalboard/client.js';
import { board, makeCard, makeContentBlock } from './fixtures.js';

const config: Config = {
  FOCALBOARD_HOST: 'https://example.test',
  FOCALBOARD_USERNAME: 'bruno',
  FOCALBOARD_PASSWORD: 'secret',
};

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(JSON.stringify(body)),
  };
}

function binaryResponse(status: number, data: string, contentType: string) {
  const bytes = new TextEncoder().encode(data);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(data),
    arrayBuffer: () => Promise.resolve(bytes.buffer),
    headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? contentType : null) },
  };
}

function call(mock: ReturnType<typeof vi.fn>, index: number): [string, RequestInit] {
  const entry = mock.mock.calls[index];
  if (!entry) throw new Error(`expected a fetch call at index ${index}, got none`);
  return entry as [string, RequestInit];
}

function stub(...responses: (ReturnType<typeof jsonResponse> | ReturnType<typeof binaryResponse>)[]) {
  const fetchMock = vi.fn();
  for (const response of responses) fetchMock.mockResolvedValueOnce(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('FocalboardClient auth', () => {
  it('logs in lazily and attaches the bearer token to subsequent requests', async () => {
    const fetchMock = stub(jsonResponse(200, { token: 'tok-1' }), jsonResponse(200, []));

    const client = new FocalboardClient(config);
    await client.listTeams();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [loginUrl, loginInit] = call(fetchMock, 0);
    const [teamsUrl, teamsInit] = call(fetchMock, 1);
    expect(loginUrl).toBe('https://example.test/api/v2/login');
    // Focalboard's whole /api/v2 router requires this header as its CSRF check
    // (server/api/api.go: checkCSRFToken) -- login is no exception.
    expect((loginInit.headers as Record<string, string>)['X-Requested-With']).toBe('XMLHttpRequest');
    expect(teamsUrl).toBe('https://example.test/api/v2/teams');
    expect((teamsInit.headers as Record<string, string>).Authorization).toBe('Bearer tok-1');
  });

  it('re-authenticates once on a 401 and retries the original request', async () => {
    const fetchMock = stub(
      jsonResponse(200, { token: 'tok-1' }),
      jsonResponse(401, { error: 'expired' }),
      jsonResponse(200, { token: 'tok-2' }),
      jsonResponse(200, [{ id: 'team-1', title: 'Team' }]),
    );

    const client = new FocalboardClient(config);
    const teams = await client.listTeams();

    expect(teams).toEqual([{ id: 'team-1', title: 'Team' }]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const [, retryInit] = call(fetchMock, 3);
    expect((retryInit.headers as Record<string, string>).Authorization).toBe('Bearer tok-2');
  });

  it('throws a FocalboardApiError carrying the HTTP status on failure', async () => {
    stub(jsonResponse(200, { token: 'tok-1' }), jsonResponse(500, { error: 'boom' }));

    const client = new FocalboardClient(config);
    await expect(client.listTeams()).rejects.toMatchObject({ status: 500 });
  });
});

describe('FocalboardClient cards', () => {
  it('creates a card via the dedicated cards endpoint with resolved properties', async () => {
    const fetchMock = stub(jsonResponse(200, { token: 'tok-1' }), jsonResponse(200, makeCard()));

    const client = new FocalboardClient(config);
    await client.createCard(board, { title: 'New task', properties: { Status: 'Todo' } });

    const [url, init] = call(fetchMock, 1);
    expect(url).toBe(`https://example.test/api/v2/boards/${board.id}/cards`);
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body as string) as { title: string; properties: Record<string, unknown> };
    expect(body).toEqual({ title: 'New task', properties: { 'prop-status': 'opt-todo' } });
  });

  it('creates multiple cards in parallel, one request per card', async () => {
    const fetchMock = stub(
      jsonResponse(200, { token: 'tok-1' }),
      jsonResponse(200, makeCard({ id: 'card-a' })),
      jsonResponse(200, makeCard({ id: 'card-b' })),
    );

    const client = new FocalboardClient(config);
    const created = await client.createCards(board, [{ title: 'A' }, { title: 'B' }]);

    expect(created.map((c) => c.id)).toEqual(['card-a', 'card-b']);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('updates a card via PATCH /cards/{id} without needing boardId in the path', async () => {
    const fetchMock = stub(jsonResponse(200, { token: 'tok-1' }), jsonResponse(200, makeCard({ title: 'Renamed' })));

    const client = new FocalboardClient(config);
    const updated = await client.updateCard(board, 'card-1', { title: 'Renamed', properties: { Status: 'Done' } });

    expect(updated.title).toBe('Renamed');
    const [url, init] = call(fetchMock, 1);
    expect(url).toBe('https://example.test/api/v2/cards/card-1');
    expect(init.method).toBe('PATCH');
    const body = JSON.parse(init.body as string) as { title: string; updatedProperties: Record<string, unknown> };
    expect(body).toEqual({ title: 'Renamed', updatedProperties: { 'prop-status': 'opt-done' } });
  });

  it('deletes a card through the generic blocks endpoint', async () => {
    const fetchMock = stub(jsonResponse(200, { token: 'tok-1' }), jsonResponse(200, undefined));

    const client = new FocalboardClient(config);
    await client.deleteCard(board.id, 'card-1');

    const [url, init] = call(fetchMock, 1);
    expect(url).toBe(`https://example.test/api/v2/boards/${board.id}/blocks/card-1`);
    expect(init.method).toBe('DELETE');
  });
});

describe('FocalboardClient content blocks', () => {
  it('lists content blocks filtered by parent and type', async () => {
    const fetchMock = stub(jsonResponse(200, { token: 'tok-1' }), jsonResponse(200, [makeContentBlock()]));

    const client = new FocalboardClient(config);
    await client.listContentBlocks(board.id, 'card-1', 'comment');

    const [url] = call(fetchMock, 1);
    expect(url).toBe(`https://example.test/api/v2/boards/${board.id}/blocks?parent_id=card-1&type=comment`);
  });

  it('adds a comment with client-supplied non-zero timestamps', async () => {
    const fetchMock = stub(
      jsonResponse(200, { token: 'tok-1' }),
      jsonResponse(200, [makeContentBlock({ type: 'comment', title: 'nice' })]),
    );

    const client = new FocalboardClient(config);
    const comment = await client.addComment(board.id, 'card-1', 'nice');

    expect(comment.title).toBe('nice');
    const [url, init] = call(fetchMock, 1);
    expect(url).toBe(`https://example.test/api/v2/boards/${board.id}/blocks`);
    const [sentBlock] = JSON.parse(init.body as string) as { type: string; createAt: number; updateAt: number }[];
    expect(sentBlock).toBeDefined();
    expect(sentBlock!.type).toBe('comment');
    expect(sentBlock!.createAt).toBeGreaterThan(0);
    expect(sentBlock!.updateAt).toBeGreaterThan(0);
  });

  it('adding a checklist item creates a checkbox block and appends it to the card contentOrder', async () => {
    const checkboxBlock = makeContentBlock({ id: 'block-checklist', type: 'checkbox', title: 'Write tests' });
    const card = makeCard({ contentOrder: ['existing-block'] });
    const fetchMock = stub(
      jsonResponse(200, { token: 'tok-1' }), // login
      jsonResponse(200, [checkboxBlock]), // create checkbox block
      jsonResponse(200, card), // getCard to read current contentOrder
      jsonResponse(200, { ...card, contentOrder: [...card.contentOrder, checkboxBlock.id] }), // patch card
    );

    const client = new FocalboardClient(config);
    const item = await client.addChecklistItem(board.id, card.id, 'Write tests');

    expect(item.id).toBe('block-checklist');
    const [createUrl, createInit] = call(fetchMock, 1);
    expect(createUrl).toBe(`https://example.test/api/v2/boards/${board.id}/blocks`);
    const [sentBlock] = JSON.parse(createInit.body as string) as { type: string; fields: { value: boolean } }[];
    expect(sentBlock!.type).toBe('checkbox');
    expect(sentBlock!.fields.value).toBe(false);

    const [patchUrl, patchInit] = call(fetchMock, 3);
    expect(patchUrl).toBe(`https://example.test/api/v2/cards/${card.id}`);
    const patchBody = JSON.parse(patchInit.body as string) as { contentOrder: string[] };
    expect(patchBody.contentOrder).toEqual(['existing-block', 'block-checklist']);
  });

  it('toggles a checklist item by patching the block directly', async () => {
    const fetchMock = stub(jsonResponse(200, { token: 'tok-1' }), jsonResponse(200, undefined));

    const client = new FocalboardClient(config);
    await client.setChecklistItemChecked(board.id, 'block-checklist', true);

    const [url, init] = call(fetchMock, 1);
    expect(url).toBe(`https://example.test/api/v2/boards/${board.id}/blocks/block-checklist`);
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({ updatedFields: { value: true } });
  });
});

describe('FocalboardClient files', () => {
  it('downloads a file and returns its bytes with the content-type header', async () => {
    const fetchMock = stub(
      jsonResponse(200, { token: 'tok-1' }),
      binaryResponse(200, 'fake-image-bytes', 'image/png'),
    );

    const client = new FocalboardClient(config);
    const file = await client.downloadFile('team-1', board.id, 'file-123.png');

    expect(file.mimeType).toBe('image/png');
    expect(file.data.toString('utf-8')).toBe('fake-image-bytes');
    const [url] = call(fetchMock, 1);
    expect(url).toBe(`https://example.test/api/v2/files/teams/team-1/${board.id}/file-123.png`);
  });

  it('throws a FocalboardApiError when the file download fails', async () => {
    stub(jsonResponse(200, { token: 'tok-1' }), jsonResponse(404, { error: 'not found' }));

    const client = new FocalboardClient(config);
    await expect(client.downloadFile('team-1', board.id, 'missing.png')).rejects.toMatchObject({ status: 404 });
  });

  it('url-encodes the fileId path segment', async () => {
    const fetchMock = stub(
      jsonResponse(200, { token: 'tok-1' }),
      binaryResponse(200, 'bytes', 'image/png'),
    );

    const client = new FocalboardClient(config);
    await client.downloadFile('team-1', board.id, 'weird file.png');

    const [url] = call(fetchMock, 1);
    expect(url).toBe(`https://example.test/api/v2/files/teams/team-1/${board.id}/weird%20file.png`);
  });
});
