import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { FocalboardClient } from '../focalboard/client.js';
import type { Board } from '../focalboard/types.js';
import { errorResult, textResult } from './result.js';

function summarizeBoard(board: Board) {
  return {
    id: board.id,
    title: board.title,
    description: board.description,
    properties: board.cardProperties.map((p) => ({ name: p.name, type: p.type })),
  };
}

/** Most self-hosted instances have exactly one team, so teamId is a needless round trip in the common case. */
async function resolveTeamId(client: FocalboardClient, teamId: string | undefined): Promise<string> {
  if (teamId) return teamId;

  const teams = await client.listTeams();
  if (teams.length === 1) {
    return teams[0]!.id;
  }
  const options = teams.map((t) => `${t.title} (${t.id})`).join(', ') || '(none)';
  throw new Error(`No teamId given and this instance has ${teams.length} teams. Pick one: ${options}`);
}

export function registerBoardTools(server: McpServer, client: FocalboardClient): void {
  server.registerTool(
    'list_teams',
    {
      title: 'List teams',
      description: 'List the teams (workspaces) visible to the authenticated Focalboard user.',
    },
    async () => {
      try {
        const teams = await client.listTeams();
        return textResult(teams.map((t) => ({ id: t.id, title: t.title })));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'list_boards',
    {
      title: 'List boards',
      description:
        'List all boards for a team. teamId can be omitted if the instance has only one team (the common case for self-hosted setups).',
      inputSchema: { teamId: z.string().optional().describe('Team id, from list_teams. Optional if there is only one team.') },
    },
    async ({ teamId }) => {
      try {
        const resolvedTeamId = await resolveTeamId(client, teamId);
        const boards = await client.listBoards(resolvedTeamId);
        return textResult(boards.map(summarizeBoard));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'get_board',
    {
      title: 'Get board',
      description: 'Get a single board, including its card properties (columns) and their options.',
      inputSchema: { boardId: z.string() },
    },
    async ({ boardId }) => {
      try {
        const board = await client.getBoard(boardId);
        return textResult({
          id: board.id,
          title: board.title,
          description: board.description,
          properties: board.cardProperties.map((p) => ({
            name: p.name,
            type: p.type,
            options: p.options?.map((o) => o.value),
          })),
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'search_boards',
    {
      title: 'Search boards',
      description: 'Search board titles across the whole Focalboard instance.',
      inputSchema: { query: z.string().min(1) },
    },
    async ({ query }) => {
      try {
        const boards = await client.searchBoards(query);
        return textResult(boards.map(summarizeBoard));
      } catch (error) {
        return errorResult(error);
      }
    },
  );
}
