import type { Board, Card, ContentBlock } from '../src/focalboard/types.js';

export const board: Board = {
  id: 'board-1',
  teamId: 'team-1',
  title: 'Kaizen Roadmap',
  description: '',
  icon: '',
  isTemplate: false,
  createAt: 0,
  updateAt: 0,
  deleteAt: 0,
  cardProperties: [
    {
      id: 'prop-status',
      name: 'Status',
      type: 'select',
      options: [
        { id: 'opt-todo', value: 'Todo', color: 'gray' },
        { id: 'opt-doing', value: 'Doing', color: 'yellow' },
        { id: 'opt-done', value: 'Done', color: 'green' },
      ],
    },
    {
      id: 'prop-tags',
      name: 'Tags',
      type: 'multiSelect',
      options: [
        { id: 'opt-backend', value: 'Backend', color: 'blue' },
        { id: 'opt-frontend', value: 'Frontend', color: 'purple' },
      ],
    },
    {
      id: 'prop-notes',
      name: 'Notes',
      type: 'text',
    },
  ],
};

export function makeCard(overrides: Partial<Card> = {}): Card {
  return {
    id: 'card-1',
    boardId: board.id,
    createdBy: 'user-1',
    modifiedBy: 'user-1',
    title: 'Ship the MCP server',
    contentOrder: [],
    icon: '',
    isTemplate: false,
    properties: {
      'prop-status': 'opt-doing',
      'prop-tags': ['opt-backend'],
      'prop-notes': 'first draft',
    },
    createAt: 1000,
    updateAt: 2000,
    deleteAt: 0,
    ...overrides,
  };
}

export function makeContentBlock(overrides: Partial<ContentBlock> = {}): ContentBlock {
  return {
    id: 'block-1',
    parentId: 'card-1',
    boardId: board.id,
    createdBy: 'user-1',
    modifiedBy: 'user-1',
    schema: 1,
    type: 'comment',
    title: 'Looks good',
    fields: {},
    createAt: 1500,
    updateAt: 1500,
    deleteAt: 0,
    ...overrides,
  };
}
