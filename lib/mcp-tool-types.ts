import type { MessageKey, MessageParams } from '@/lib/translations';
export interface McpTool {
  name: string; description: string;
  inputSchema: { type: string; properties: Record<string, Record<string, unknown>>; required: string[]; additionalProperties: boolean };
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
}
export class McpToolError extends Error {
  constructor(message: string, readonly messageKey?: MessageKey, readonly messageParams?: MessageParams) { super(message); }
}
