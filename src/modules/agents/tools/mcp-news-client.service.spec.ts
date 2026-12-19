import type { StructuredToolInterface } from '@langchain/core/tools';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { EnvConfig } from '../../../config/env.schema.js';
import {
  type McpClientFactory,
  McpNewsClientService,
} from './mcp-news-client.service.js';

function createConfig(values: Record<string, unknown>) {
  return {
    get: vi.fn((key: string) => values[key]),
  } as unknown as ConfigService<EnvConfig, true>;
}

describe('McpNewsClientService', () => {
  it('returns empty array without connecting when MCP_NEWS_ENABLED is false', async () => {
    const factory: McpClientFactory = vi.fn();
    const service = new McpNewsClientService(
      createConfig({ MCP_NEWS_ENABLED: false }),
      factory,
    );

    await expect(service.getTools()).resolves.toEqual([]);
    expect(factory).not.toHaveBeenCalled();
  });

  it('loads and caches tools from stdio MCP server when enabled', async () => {
    const fakeTool = { name: 'mcp__brazil_news__search_g1' } as StructuredToolInterface;
    const listTools = vi.fn().mockResolvedValue([fakeTool]);
    const close = vi.fn().mockResolvedValue(undefined);
    const factory = vi.fn().mockReturnValue({ listTools, close });

    const service = new McpNewsClientService(
      createConfig({
        MCP_NEWS_ENABLED: true,
        MCP_NEWS_TRANSPORT: 'stdio',
        MCP_NEWS_COMMAND: 'node',
        MCP_NEWS_ARGS: '/mcp/dist/index.js',
      }),
      factory,
    );

    const first = await service.getTools();
    const second = await service.getTools();

    expect(first).toEqual([fakeTool]);
    expect(second).toEqual([fakeTool]);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(listTools).toHaveBeenCalledTimes(1);

    await service.onModuleDestroy();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('degrades gracefully and returns empty array when MCP server fails', async () => {
    const close = vi.fn().mockResolvedValue(undefined);
    const factory = vi.fn().mockReturnValue({
      listTools: vi.fn().mockRejectedValue(new Error('ENOENT')),
      close,
    });

    const service = new McpNewsClientService(
      createConfig({
        MCP_NEWS_ENABLED: true,
        MCP_NEWS_TRANSPORT: 'stdio',
        MCP_NEWS_COMMAND: 'node',
        MCP_NEWS_ARGS: '/missing/server.js',
      }),
      factory,
    );

    await expect(service.getTools()).resolves.toEqual([]);
    expect(close).toHaveBeenCalledTimes(1);
  });
});
