import { END, START, StateGraph } from '@langchain/langgraph';
import { Injectable } from '@nestjs/common';
import {
  type VerificationGraphState,
  VerificationStateAnnotation,
} from './graph/verification.state.js';
import { LangfuseTracingService } from './langfuse-tracing.service.js';
import { ClaimExtractorNode } from './nodes/claim-extractor.node.js';
import { EditorialMemoryNode } from './nodes/editorial-memory.node.js';
import { LegalRiskNode } from './nodes/legal-risk.node.js';
import { OfficialSourcesNode } from './nodes/official-sources.node.js';

export type VerificationPipelineStage =
  | 'EXTRACTING_CLAIMS'
  | 'CHECKING_ARCHIVE'
  | 'CHECKING_OFFICIAL_SOURCES'
  | 'ASSESSING_LEGAL_RISK';

export interface VerificationGraphInput {
  verificationId: string;
  userId?: string;
  title: string;
  rawText: string;
}

export interface VerificationGraphCallbacks {
  onStageChange?: (
    stage: VerificationPipelineStage,
    message: string,
  ) => Promise<void> | void;
}

@Injectable()
export class VerificationGraphService {
  constructor(
    private readonly claimExtractor: ClaimExtractorNode,
    private readonly editorialMemory: EditorialMemoryNode,
    private readonly officialSources: OfficialSourcesNode,
    private readonly legalRisk: LegalRiskNode,
    private readonly langfuseTracing: LangfuseTracingService,
  ) {}

  async run(
    input: VerificationGraphInput,
    callbacks?: VerificationGraphCallbacks,
  ): Promise<VerificationGraphState> {
    const notify = async (
      stage: VerificationPipelineStage,
      message: string,
    ): Promise<void> => {
      if (callbacks?.onStageChange) {
        await callbacks.onStageChange(stage, message);
      }
    };

    const graph = new StateGraph(VerificationStateAnnotation)
      .addNode('extractor', async (state) => {
        await notify(
          'EXTRACTING_CLAIMS',
          'Extraindo afirmações factuais, entidades, datas e números...',
        );
        return this.claimExtractor.execute(state);
      })
      .addNode('editorial_memory', async (state) => {
        await notify(
          'CHECKING_ARCHIVE',
          'Consultando acervo editorial (RAG) em busca de histórico e contradições...',
        );
        return this.editorialMemory.execute(state);
      })
      .addNode('official_sources', async (state) => {
        await notify(
          'CHECKING_OFFICIAL_SOURCES',
          'Verificando fontes oficiais (IBGE/Câmara) e portais de notícias via MCP...',
        );
        return this.officialSources.execute(state);
      })
      .addNode('legal_risk', async (state) => {
        await notify(
          'ASSESSING_LEGAL_RISK',
          'Avaliando risco jurídico e necessidade de ouvir o outro lado...',
        );
        return this.legalRisk.execute(state);
      })
      .addEdge(START, 'extractor')
      .addEdge('extractor', 'editorial_memory')
      .addEdge('editorial_memory', 'official_sources')
      .addEdge('official_sources', 'legal_risk')
      .addEdge('legal_risk', END)
      .compile();

    const langfuseCallbacks = this.langfuseTracing.getCallbacks({
      verificationId: input.verificationId,
      userId: input.userId,
    });

    try {
      return await graph.invoke(
        {
          verificationId: input.verificationId,
          title: input.title,
          rawText: input.rawText,
        },
        langfuseCallbacks.length > 0
          ? { callbacks: langfuseCallbacks }
          : undefined,
      );
    } finally {
      await this.langfuseTracing.flush();
    }
  }
}
