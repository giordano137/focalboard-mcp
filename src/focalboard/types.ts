export class FocalboardApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'FocalboardApiError';
  }
}

export interface Team {
  id: string;
  title: string;
}

export interface PropertyOption {
  id: string;
  value: string;
  color: string;
}

export interface PropertyTemplate {
  id: string;
  name: string;
  type: string;
  options?: PropertyOption[];
}

export interface Board {
  id: string;
  teamId: string;
  title: string;
  description: string;
  icon: string;
  isTemplate: boolean;
  cardProperties: PropertyTemplate[];
  createAt: number;
  updateAt: number;
  deleteAt: number;
}

/**
 * A card, as returned by Focalboard's dedicated Cards API
 * (server/model/card.go). Properties are keyed directly by property id here
 * -- unlike generic blocks, cards do not nest them under `fields`.
 */
export interface Card {
  id: string;
  boardId: string;
  createdBy: string;
  modifiedBy: string;
  title: string;
  contentOrder: string[];
  icon: string;
  isTemplate: boolean;
  properties: Record<string, unknown>;
  createAt: number;
  updateAt: number;
  deleteAt: number;
}

export interface CardInput {
  title: string;
  properties?: Record<string, string | string[]>;
}

/** Maps to server/model/card.go CardPatch. */
export interface CardPatch {
  title?: string;
  contentOrder?: string[];
  icon?: string;
  updatedProperties?: Record<string, unknown>;
}

/**
 * A generic content block (comment, checkbox, text, ...), as used by the
 * legacy Blocks API (server/api/blocks.go). Comments and checklist items are
 * still exposed only through this API, not the dedicated Cards API.
 */
export type BlockType = 'text' | 'checkbox' | 'comment' | 'image' | 'attachment' | 'divider';

export interface ContentBlock {
  id: string;
  parentId: string;
  boardId: string;
  createdBy: string;
  modifiedBy: string;
  schema: number;
  type: BlockType;
  title: string;
  fields: Record<string, unknown>;
  createAt: number;
  updateAt: number;
  deleteAt: number;
}

export interface BlockPatch {
  title?: string;
  updatedFields?: Record<string, unknown>;
  deletedFields?: string[];
}
