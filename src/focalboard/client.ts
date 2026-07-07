import type { Config } from '../config.js';
import { resolvePropertyInput } from './properties.js';
import type { Board, BlockType, Card, CardInput, CardPatch, ContentBlock, Team } from './types.js';
import { FocalboardApiError } from './types.js';

interface LoginResponse {
  token: string;
}

export class FocalboardClient {
  private token: string | null = null;
  private pendingLogin: Promise<void> | null = null;

  constructor(private readonly config: Config) {}

  private async login(): Promise<void> {
    const response = await fetch(`${this.config.FOCALBOARD_HOST}/api/v2/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        type: 'normal',
        username: this.config.FOCALBOARD_USERNAME,
        email: this.config.FOCALBOARD_USERNAME,
        password: this.config.FOCALBOARD_PASSWORD,
      }),
    });

    const text = await response.text();
    if (!response.ok) {
      throw new FocalboardApiError(`Login failed: ${response.status} ${text}`, response.status);
    }

    const data = JSON.parse(text) as LoginResponse;
    this.token = data.token;
  }

  /** Ensures concurrent requests share a single in-flight login instead of each triggering their own. */
  private async ensureLoggedIn(): Promise<void> {
    if (this.token) return;
    this.pendingLogin ??= this.login().finally(() => {
      this.pendingLogin = null;
    });
    await this.pendingLogin;
  }

  private async authorizedFetch(method: string, path: string, body?: unknown, isRetry = false): Promise<Response> {
    await this.ensureLoggedIn();

    const response = await fetch(`${this.config.FOCALBOARD_HOST}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        'X-Requested-With': 'XMLHttpRequest',
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (response.status === 401 && !isRetry) {
      this.token = null;
      return this.authorizedFetch(method, path, body, true);
    }

    return response;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await this.authorizedFetch(method, path, body);
    const text = await response.text();
    if (!response.ok) {
      throw new FocalboardApiError(`${method} ${path} failed: ${response.status} ${text}`, response.status);
    }

    return (text ? JSON.parse(text) : undefined) as T;
  }

  /** Downloads an uploaded file (e.g. an image attached to a card) as raw bytes. */
  async downloadFile(teamId: string, boardId: string, fileId: string): Promise<{ data: Buffer; mimeType: string }> {
    const path = `/api/v2/files/teams/${teamId}/${boardId}/${encodeURIComponent(fileId)}`;
    const response = await this.authorizedFetch('GET', path);
    if (!response.ok) {
      const text = await response.text();
      throw new FocalboardApiError(`GET ${path} failed: ${response.status} ${text}`, response.status);
    }
    const arrayBuffer = await response.arrayBuffer();
    const mimeType = response.headers.get('content-type') ?? 'application/octet-stream';
    return { data: Buffer.from(arrayBuffer), mimeType };
  }

  listTeams(): Promise<Team[]> {
    return this.request<Team[]>('GET', '/api/v2/teams');
  }

  listBoards(teamId: string): Promise<Board[]> {
    return this.request<Board[]>('GET', `/api/v2/teams/${teamId}/boards`);
  }

  getBoard(boardId: string): Promise<Board> {
    return this.request<Board>('GET', `/api/v2/boards/${boardId}`);
  }

  /** Searches board titles across the whole instance (no team scoping needed). */
  searchBoards(term: string): Promise<Board[]> {
    return this.request<Board[]>('GET', `/api/v2/boards/search?q=${encodeURIComponent(term)}`);
  }

  listCards(boardId: string, page = 0, perPage = 100): Promise<Card[]> {
    return this.request<Card[]>('GET', `/api/v2/boards/${boardId}/cards?page=${page}&per_page=${perPage}`);
  }

  getCard(cardId: string): Promise<Card> {
    return this.request<Card>('GET', `/api/v2/cards/${cardId}`);
  }

  createCard(board: Board, input: CardInput): Promise<Card> {
    return this.request<Card>('POST', `/api/v2/boards/${board.id}/cards`, {
      title: input.title,
      properties: input.properties ? resolvePropertyInput(board, input.properties) : {},
    });
  }

  createCards(board: Board, inputs: CardInput[]): Promise<Card[]> {
    return Promise.all(inputs.map((input) => this.createCard(board, input)));
  }

  updateCard(
    board: Board,
    cardId: string,
    patch: { title?: string; properties?: Record<string, string | string[]> },
  ): Promise<Card> {
    const cardPatch: CardPatch = {};
    if (patch.title !== undefined) {
      cardPatch.title = patch.title;
    }
    if (patch.properties !== undefined) {
      cardPatch.updatedProperties = resolvePropertyInput(board, patch.properties);
    }
    return this.request<Card>('PATCH', `/api/v2/cards/${cardId}`, cardPatch);
  }

  async deleteCard(boardId: string, cardId: string): Promise<void> {
    await this.request<void>('DELETE', `/api/v2/boards/${boardId}/blocks/${cardId}`);
  }

  /** Comments and checklist items are still only reachable through the generic blocks API. */
  listContentBlocks(boardId: string, parentId: string, type?: BlockType): Promise<ContentBlock[]> {
    const typeParam = type ? `&type=${type}` : '';
    return this.request<ContentBlock[]>('GET', `/api/v2/boards/${boardId}/blocks?parent_id=${parentId}${typeParam}`);
  }

  private async createContentBlock(
    boardId: string,
    parentId: string,
    type: BlockType,
    title: string,
    fields: Record<string, unknown> = {},
  ): Promise<ContentBlock> {
    const now = Date.now();
    const blocks = await this.request<ContentBlock[]>('POST', `/api/v2/boards/${boardId}/blocks`, [
      {
        boardId,
        parentId,
        schema: 1,
        type,
        title,
        fields,
        createAt: now,
        updateAt: now,
      },
    ]);
    const block = blocks[0];
    if (!block) {
      throw new Error(`Focalboard did not return the created ${type} block`);
    }
    return block;
  }

  addComment(boardId: string, cardId: string, text: string): Promise<ContentBlock> {
    return this.createContentBlock(boardId, cardId, 'comment', text);
  }

  async addChecklistItem(boardId: string, cardId: string, text: string, checked = false): Promise<ContentBlock> {
    const item = await this.createContentBlock(boardId, cardId, 'checkbox', text, { value: checked });
    // Checklist items only render on the card in Focalboard's UI if they're
    // listed in the card's contentOrder -- creating the block alone is not enough.
    const card = await this.getCard(cardId);
    await this.request<Card>('PATCH', `/api/v2/cards/${cardId}`, {
      contentOrder: [...card.contentOrder, item.id],
    } satisfies CardPatch);
    return item;
  }

  async setChecklistItemChecked(boardId: string, blockId: string, checked: boolean): Promise<void> {
    await this.request<void>('PATCH', `/api/v2/boards/${boardId}/blocks/${blockId}`, {
      updatedFields: { value: checked },
    });
  }
}
