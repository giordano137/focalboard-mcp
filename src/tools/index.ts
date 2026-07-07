import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { FocalboardClient } from '../focalboard/client.js';
import { registerBoardTools } from './boards.js';
import { registerCardTools } from './cards.js';

export function registerTools(server: McpServer, client: FocalboardClient): void {
  registerBoardTools(server, client);
  registerCardTools(server, client);
}
