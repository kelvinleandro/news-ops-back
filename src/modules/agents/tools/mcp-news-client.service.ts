import type { StructuredToolInterface } from '@langchain/core/tools';
import {
  MCPAdapter,
  type MCPAdapterConfig,
} from '@langchain/mcp-adapters';
import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../../../config/env.schema.js';

export interface McpClientLike {
  listTools(): Promise<StructuredToolInterface[]>;
  close(): Promise<void>;
}

export type McpClientFactory = (config: MCPAdapterConfig) => McpClientLike;

const MCP_CONNECT_TIMEOUT_MS = 15_000;

function parseMcpArgs(rawArgs: string): string[] {
  const trimmed = rawArgs.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map(String);
      }
    } catch {
      // Fall back to whitespace splitting
    }
  }

  return trimmed.split(/\s+/).filter(Boolean);
}

@Injectable()
export class McpNewsClientService implements OnModuleDestroy {
  private readonly logger = new Logger(McpNewsClientService.name);
  private client: McpClientLike | null = null;
  private cachedTools: StructuredToolInterface[] | null = null;
  private readonly createClient: McpClientFactory;

  constructor(
    private readonly config: ConfigService<EnvConfig, true>,
    @Optional() clientFactory?: McpClientFactory,
  ) {
    this.createClient = clientFactory ?? ((cfg) => new MCPAdapter(cfg));
  }

  async getTools(): Promise<StructuredToolInterface[]> {
    const enabled = this.config.get('MCP_NEWS_ENABLED', { infer: true });
    if (!enabled) {
      return [];
    }

    if (this.cachedTools) {
      return this.cachedTools;
    }

    const serverConfig = this.buildServerConfig();
    if (!serverConfig) {
      this.logger.warn(
        'MCP_NEWS_ENABLED is true, but transport settings (command/args or url) are incomplete. Skipping MCP tools.',
      );
      return [];
    }

    try {
      this.client = this.createClient({
        onConnectionError: 'ignore',
        prefixToolNameWithServerName: true,
        additionalToolNamePrefix: 'mcp',
        servers: {
          brazil_news: serverConfig,
        },
      });

      const tools = await Promise.race([
        this.client.listTools(),
        new Promise<never>((_resolve, reject) => {
          setTimeout(
            () => reject(new Error('MCP server connection timed out')),
            MCP_CONNECT_TIMEOUT_MS,
          );
        }),
      ]);

      this.cachedTools = tools;
      this.logger.log(
        `Loaded ${tools.length} tool(s) from external Brazilian news MCP server`,
      );
      return tools;
    } catch (error) {
      this.logger.warn(
        `External MCP news server unavailable — continuing with official APIs & RAG only. Reason: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      await this.safeCloseClient();
      return [];
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.safeCloseClient();
  }

  private buildServerConfig():
    | { transport: 'stdio'; command: string; args: string[] }
    | { transport: 'http'; url: string }
    | null {
    const transport = this.config.get('MCP_NEWS_TRANSPORT', { infer: true });

    if (transport === 'http') {
      const url = this.config.get('MCP_NEWS_URL', { infer: true })?.trim();
      if (!url) return null;
      return { transport: 'http', url };
    }

    const command = this.config
      .get('MCP_NEWS_COMMAND', { infer: true })
      ?.trim();
    if (!command) return null;

    const rawArgs =
      this.config.get('MCP_NEWS_ARGS', { infer: true })?.trim() ?? '';
    const args = parseMcpArgs(rawArgs);

    return {
      transport: 'stdio',
      command,
      args,
    };
  }

  private async safeCloseClient(): Promise<void> {
    if (!this.client) return;
    try {
      await this.client.close();
    } catch {
      // Ignore close errors during shutdown/fallback
    } finally {
      this.client = null;
      this.cachedTools = null;
    }
  }
}
