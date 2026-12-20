import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type ArchiveSearchHit,
  ArchiveService,
} from '../../archive/archive.service.js';
import type {
  ClaimVerdictSummary,
  CollectedEvidence,
  VerificationGraphState,
  VerificationGraphUpdate,
} from '../graph/verification.state.js';
import { type AgentChatModel, FAST_CHAT_MODEL } from '../llm.provider.js';
import { editorialMemoryOutputSchema } from '../schemas/agent-outputs.schema.js';

const MIN_SIMILARITY_SCORE = 0.45;

const EDITORIAL_MEMORY_SYSTEM_PROMPT = `Você é o Agente de Memória Editorial (RAG) de uma redação jornalística.
Compare cada afirmação extraída com os trechos reais recuperados do acervo histórico da emissora.
Regras estritas:
- Use APENAS os trechos fornecidos do acervo; nunca invente matérias, datas ou declarações.
- Se um trecho do acervo contradizer diretamente a afirmação (por exemplo, um político afirmando hoje o oposto do que disse anteriormente), marque verdict = "CONTRADICTED" e contradictionDetected = true.
- Se um trecho confirmar a afirmação, marque verdict = "VERIFIED".
- Se os trechos não tiverem relação suficiente para confirmar ou refutar, marque verdict = "INSUFFICIENT_EVIDENCE".
- Sempre preencha citedArticleIds apenas com IDs presentes nos trechos fornecidos.`;

@Injectable()
export class EditorialMemoryNode {
  private readonly logger = new Logger(EditorialMemoryNode.name);

  constructor(
    @Inject(FAST_CHAT_MODEL)
    private readonly fastModel: AgentChatModel,
    private readonly archiveService: ArchiveService,
  ) {}

  async execute(
    state: VerificationGraphState,
  ): Promise<VerificationGraphUpdate> {
    if (state.claims.length === 0) {
      return {};
    }

    const hitsByClaim = new Map<number, ArchiveSearchHit[]>();
    const allHitsByArticleId = new Map<string, ArchiveSearchHit>();

    for (let i = 0; i < state.claims.length; i += 1) {
      const claim = state.claims[i];
      try {
        const hits = await this.archiveService.searchSimilar(
          claim.claimText,
          4,
        );
        const relevant = hits.filter(
          (hit) => hit.similarityScore >= MIN_SIMILARITY_SCORE,
        );
        hitsByClaim.set(i, relevant);
        for (const hit of relevant) {
          allHitsByArticleId.set(hit.articleId, hit);
        }
      } catch (error) {
        this.logger.warn(
          `Archive RAG search failed for claim #${i}: ${error instanceof Error ? error.message : String(error)}`,
        );
        hitsByClaim.set(i, []);
      }
    }

    const hasAnyRelevantHit = Array.from(hitsByClaim.values()).some(
      (hits) => hits.length > 0,
    );

    if (!hasAnyRelevantHit) {
      const fallbackAssessments: Record<number, ClaimVerdictSummary> = {};
      state.claims.forEach((_claim, index) => {
        fallbackAssessments[index] = {
          claimIndex: index,
          verdict: 'INSUFFICIENT_EVIDENCE',
          confidence: 0,
          summary:
            'Nenhuma matéria relevante encontrada no acervo editorial interno.',
        };
      });

      return { claimAssessments: fallbackAssessments };
    }

    try {
      const structuredModel = this.fastModel.model.withStructuredOutput(
        editorialMemoryOutputSchema,
      );

      const promptPayload = state.claims.map((claim, index) => ({
        claimIndex: index,
        claimText: claim.claimText,
        archiveExcerpts: (hitsByClaim.get(index) ?? []).map((hit) => ({
          articleId: hit.articleId,
          title: hit.title,
          publishedAt: hit.publishedAt,
          similarityScore: hit.similarityScore,
          excerpt: hit.excerpt,
        })),
      }));

      const parsed = await structuredModel.invoke([
        new SystemMessage(EDITORIAL_MEMORY_SYSTEM_PROMPT),
        new HumanMessage(JSON.stringify(promptPayload, null, 2)),
      ]);

      const claimAssessments: Record<number, ClaimVerdictSummary> = {};
      const evidences: CollectedEvidence[] = [];

      for (const assessment of parsed.assessments) {
        claimAssessments[assessment.claimIndex] = {
          claimIndex: assessment.claimIndex,
          verdict: assessment.verdict,
          confidence: assessment.confidence,
          summary: assessment.summary,
        };

        for (const articleId of assessment.citedArticleIds) {
          const hit = allHitsByArticleId.get(articleId);
          if (!hit) continue;

          evidences.push({
            claimIndex: assessment.claimIndex,
            sourceType: 'EDITORIAL_ARCHIVE',
            sourceName: hit.title,
            sourceRef: hit.url ?? hit.articleId,
            excerpt: hit.excerpt,
            supportsClaim:
              assessment.verdict === 'VERIFIED'
                ? true
                : assessment.verdict === 'CONTRADICTED'
                  ? false
                  : null,
            contradictionDetected: assessment.contradictionDetected,
            metadata: {
              articleId: hit.articleId,
              publishedAt: hit.publishedAt,
              author: hit.author,
              similarityScore: hit.similarityScore,
            },
          });
        }
      }

      return { claimAssessments, evidences };
    } catch (error) {
      this.logger.error(
        `Editorial memory evaluation failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return {};
    }
  }
}
