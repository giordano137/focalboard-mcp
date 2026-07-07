import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

export function textResult(data: unknown, extra: CallToolResult['content'] = []): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }, ...extra] };
}

export function errorResult(error: unknown): CallToolResult {
  const message = error instanceof Error ? error.message : String(error);
  return { content: [{ type: 'text', text: message }], isError: true };
}
