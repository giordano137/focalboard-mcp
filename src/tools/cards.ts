import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { FocalboardClient } from '../focalboard/client.js';
import { humanizeCardProperties } from '../focalboard/properties.js';
import type { Board, Card, ContentBlock } from '../focalboard/types.js';
import { mimeTypeFromFilename } from '../util/mime.js';
import { errorResult, textResult } from './result.js';

type ImageContent = Extract<CallToolResult['content'][number], { type: 'image' }>;

const propertyValueSchema = z.union([z.string(), z.array(z.string())]);
const propertiesSchema = z
  .record(z.string(), propertyValueSchema)
  .describe('Property values keyed by property name (e.g. "Status": "Done"), as shown by get_board.');

function summarizeCard(board: Board, card: Card) {
  return {
    id: card.id,
    boardId: card.boardId,
    title: card.title,
    properties: humanizeCardProperties(board, card),
    createdAt: new Date(card.createAt).toISOString(),
    updatedAt: new Date(card.updateAt).toISOString(),
  };
}

function summarizeComment(block: ContentBlock) {
  return { id: block.id, text: block.title, createdAt: new Date(block.createAt).toISOString() };
}

function summarizeChecklistItem(block: ContentBlock) {
  return { id: block.id, text: block.title, checked: Boolean(block.fields.value) };
}

function summarizeContentBlock(block: ContentBlock) {
  return { id: block.id, type: block.type, text: block.title };
}

function byContentOrder(order: string[]) {
  return (a: ContentBlock, b: ContentBlock) => order.indexOf(a.id) - order.indexOf(b.id);
}

export interface CardDetail {
  summary: ReturnType<typeof summarizeCard> & {
    content: ReturnType<typeof summarizeContentBlock>[];
    comments: ReturnType<typeof summarizeComment>[];
    checklist: ReturnType<typeof summarizeChecklistItem>[];
  };
  board: Board;
  blocks: ContentBlock[];
}

export async function getCardWithContent(client: FocalboardClient, cardId: string): Promise<CardDetail> {
  const card = await client.getCard(cardId);
  const board = await client.getBoard(card.boardId);
  // Fetch every block parented to this card in one call and partition by type -- filtering
  // server-side to just 'comment'/'checkbox' silently drops card-body content (text, divider,
  // image, attachment blocks), which is where most of a card's actual written content lives.
  const blocks = await client.listContentBlocks(card.boardId, cardId);
  const comments = blocks.filter((b) => b.type === 'comment');
  const checklistItems = blocks.filter((b) => b.type === 'checkbox');
  const content = blocks.filter((b) => b.type !== 'comment' && b.type !== 'checkbox');

  const order = card.contentOrder;
  const orderedChecklistItems = [...checklistItems].sort(byContentOrder(order));
  const orderedContent = [...content].sort(byContentOrder(order));

  const summary = {
    ...summarizeCard(board, card),
    content: orderedContent.map(summarizeContentBlock),
    comments: comments.map(summarizeComment),
    checklist: orderedChecklistItems.map(summarizeChecklistItem),
  };

  return { summary, board, blocks };
}

/**
 * Downloads any 'image' content blocks as base64 so they can be attached to the tool result --
 * without this, images only show up as an empty-text {type: 'image'} entry in get_card's JSON,
 * which is useless to a model that can't fetch URLs on its own.
 */
export async function fetchCardImages(
  client: FocalboardClient,
  board: Board,
  blocks: ContentBlock[],
): Promise<ImageContent[]> {
  const imageBlocks = blocks.filter((b) => b.type === 'image');
  const images = await Promise.all(
    imageBlocks.map(async (block): Promise<ImageContent | undefined> => {
      const fileId = block.fields.fileId;
      if (typeof fileId !== 'string' || !fileId) return undefined;
      try {
        const file = await client.downloadFile(board.teamId, board.id, fileId);
        const mimeType = mimeTypeFromFilename(fileId) ?? file.mimeType;
        return { type: 'image', data: file.data.toString('base64'), mimeType };
      } catch {
        // Don't fail the whole get_card if one image can't be fetched (e.g. deleted on disk).
        return undefined;
      }
    }),
  );
  return images.filter((image): image is ImageContent => image !== undefined);
}

export function registerCardTools(server: McpServer, client: FocalboardClient): void {
  server.registerTool(
    'list_cards',
    {
      title: 'List cards',
      description: 'List cards on a board, with property values resolved to human-readable names/labels.',
      inputSchema: {
        boardId: z.string(),
        page: z.number().int().min(0).optional(),
        perPage: z.number().int().min(1).max(500).optional(),
      },
    },
    async ({ boardId, page, perPage }) => {
      try {
        const [board, cards] = await Promise.all([
          client.getBoard(boardId),
          client.listCards(boardId, page, perPage),
        ]);
        return textResult(cards.map((card) => summarizeCard(board, card)));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'find_cards',
    {
      title: 'Find cards',
      description: 'Fuzzy-search card titles on a board (handles typos/partial matches), ranked by relevance.',
      inputSchema: { boardId: z.string(), query: z.string().min(1) },
    },
    async ({ boardId, query }) => {
      try {
        const [board, cards] = await Promise.all([client.getBoard(boardId), client.listCards(boardId, 0, 500)]);
        const needle = query.toLowerCase();
        const matches = cards
          .filter((card) => card.title.toLowerCase().includes(needle))
          .sort((a, b) => a.title.length - b.title.length);
        return textResult(matches.map((card) => summarizeCard(board, card)));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'get_card',
    {
      title: 'Get card',
      description:
        'Get a single card by id, including its properties (human-readable), body content (text/checklist blocks in display order, with images attached as image content), comments, and checklist items.',
      inputSchema: { cardId: z.string() },
    },
    async ({ cardId }) => {
      try {
        const { summary, board, blocks } = await getCardWithContent(client, cardId);
        const images = await fetchCardImages(client, board, blocks);
        return textResult(summary, images);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'create_cards',
    {
      title: 'Create cards',
      description:
        'Create one or more cards on a board. Property keys/values are matched by name (case-insensitive), not by internal id.',
      inputSchema: {
        boardId: z.string(),
        cards: z
          .array(
            z.object({
              title: z.string().min(1),
              properties: propertiesSchema.optional(),
            }),
          )
          .min(1),
      },
    },
    async ({ boardId, cards }) => {
      try {
        const board = await client.getBoard(boardId);
        const created = await client.createCards(board, cards);
        return textResult(created.map((card) => summarizeCard(board, card)));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'update_card',
    {
      title: 'Update card',
      description: "Update a card's title and/or property values. Only provided fields are changed.",
      inputSchema: {
        boardId: z.string(),
        cardId: z.string(),
        title: z.string().min(1).optional(),
        properties: propertiesSchema.optional(),
      },
    },
    async ({ boardId, cardId, title, properties }) => {
      try {
        const board = await client.getBoard(boardId);
        const updated = await client.updateCard(board, cardId, { title, properties });
        return textResult(summarizeCard(board, updated));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'delete_card',
    {
      title: 'Delete card',
      description: 'Permanently delete a card from a board.',
      inputSchema: { boardId: z.string(), cardId: z.string() },
    },
    async ({ boardId, cardId }) => {
      try {
        await client.deleteCard(boardId, cardId);
        return textResult({ deleted: cardId });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'add_comment',
    {
      title: 'Add comment',
      description: 'Add a comment to a card.',
      inputSchema: { boardId: z.string(), cardId: z.string(), text: z.string().min(1) },
    },
    async ({ boardId, cardId, text }) => {
      try {
        const comment = await client.addComment(boardId, cardId, text);
        return textResult(summarizeComment(comment));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'add_checklist_item',
    {
      title: 'Add checklist item',
      description: "Add a checklist item to a card's content.",
      inputSchema: {
        boardId: z.string(),
        cardId: z.string(),
        text: z.string().min(1),
        checked: z.boolean().optional(),
      },
    },
    async ({ boardId, cardId, text, checked }) => {
      try {
        const item = await client.addChecklistItem(boardId, cardId, text, checked ?? false);
        return textResult(summarizeChecklistItem(item));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'set_checklist_item',
    {
      title: 'Set checklist item',
      description: 'Check or uncheck an existing checklist item.',
      inputSchema: { boardId: z.string(), itemId: z.string(), checked: z.boolean() },
    },
    async ({ boardId, itemId, checked }) => {
      try {
        await client.setChecklistItemChecked(boardId, itemId, checked);
        return textResult({ id: itemId, checked });
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
