import { Module } from '@nestjs/common';
import { ArchiveModule } from '../archive/archive.module.js';
import { LangfuseTracingService } from './langfuse-tracing.service.js';
import { agentChatModelProviders } from './llm.provider.js';
import { ClaimExtractorNode } from './nodes/claim-extractor.node.js';
import { EditorialMemoryNode } from './nodes/editorial-memory.node.js';
import { LegalRiskNode } from './nodes/legal-risk.node.js';
import { OfficialSourcesNode } from './nodes/official-sources.node.js';
import { McpNewsClientService } from './tools/mcp-news-client.service.js';
import { VerificationGraphService } from './verification-graph.service.js';

@Module({
  imports: [ArchiveModule],
  providers: [
    ...agentChatModelProviders,
    LangfuseTracingService,
    McpNewsClientService,
    ClaimExtractorNode,
    EditorialMemoryNode,
    OfficialSourcesNode,
    LegalRiskNode,
    VerificationGraphService,
  ],
  exports: [VerificationGraphService, McpNewsClientService],
})
export class AgentsModule {}
