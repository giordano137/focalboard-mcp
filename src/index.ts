#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from './config.js';
import { FocalboardClient } from './focalboard/client.js';
import { registerTools } from './tools/index.js';

async function main() {
  const config = loadConfig();
  const client = new FocalboardClient(config);

  const server = new McpServer({ name: 'focalboard-mcp', version: '0.1.0' });
  registerTools(server, client);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  console.error('focalboard-mcp failed to start:', error);
  process.exit(1);
});
