import {
  type AIMessage,
  type BaseMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../../../config/env.schema.js';
import type {
  ClaimVerdictSummary,
  CollectedEvidence,
  VerificationGraphState,
  VerificationGraphUpdate,
} from '../graph/verification.state.js';
import { type AgentChatModel, FAST_CHAT_MODEL } from '../llm.provider.js';
import { officialSourcesOutputSchema } from '../schemas/agent-outputs.schema.js';
import { McpNewsClientService } from '../tools/mcp-news-client.service.js';
import { createOfficialApiTools } from '../tools/official-apis.tools.js';

const MAX_TOOL_ROUNDS = 3;

const TOOL_PLANNER_PROMPT = `Você é o Agente de Fontes Oficiais e Portais de Notícias de uma redação jornalística.
Use as ferramentas disponíveis (APIs oficiais como IBGE e Câmara dos Deputados, além de ferramentas MCP de portais de notícias brasileiros quando disponíveis) para buscar evidências objetivas sobre as afirmações listadas.
Regras:
- Faça consultas objetivas e concisas.
- Se uma ferramenta retornar erro ou vazio, não invente dados — siga adiante ou conclua a coleta.`;

const SYNTHESIS_PROMPT = `Você é o Agente de Fontes Oficiais e Portais de Notícias de uma redação jornalística.
Com base EXCLUSIVAMENTE nos resultados retornados pelas ferramentas (APIs oficiais e MCP), avalie cada afirmação.
Regras anti-alucinação:
- NUNCA invente links, números ou trechos que não estejam nos resultados das ferramentas.
- Se não houver evidência suficiente nas ferramentas para confirmar ou refutar uma afirmação, marque verdict = "INSUFFICIENT_EVIDENCE".
- Use sourceType = "MCP_TOOL" para dados vindos de ferramentas cujo nome começa com "mcp" e "OFFICIAL_API" para IBGE, Câmara dos Deputados ou Portal da Transparência.`;

@Injectable()
export class OfficialSourcesNode {
  private readonly logger = new Logger(OfficialSourcesNode.name);

  constructor(
    @Inject(FAST_CHAT_MODEL)
    private readonly fastModel: AgentChatModel,
    private readonly mcpNewsClient: McpNewsClientService,
    private readonly config: ConfigService<EnvConfig, true>,
  ) {}

  async execute(
    state: VerificationGraphState,
  ): Promise<VerificationGraphUpdate> {
    if (state.claims.length === 0) {
      return {};
    }

    try {
      const mcpTools = await this.mcpNewsClient.getTools();
      const officialTools = createOfficialApiTools({
        portalTransparenciaApiKey: this.config.get(
          'PORTAL_TRANSPARENCIA_API_KEY',
          { infer: true },
        ),
      });

      const allTools: StructuredToolInterface[] = [
        ...officialTools,
        ...mcpTools,
      ];
      const toolsByName = new Map(allTools.map((t) => [t.name, t]));

      const claimsSummary = state.claims.map((claim, index) => ({
        claimIndex: index,
        claimText: claim.claimText,
        entities: claim.entities,
        dates: claim.dates,
        numbers: claim.numbers,
      }));

      const collectedToolOutputs: Array<{
        toolName: string;
        args: Record<string, unknown>;
        output: string;
      }> = [];

      if (
        allTools.length > 0 &&
        typeof this.fastModel.model.bindTools === 'function'
      ) {
        const modelWithTools = this.fastModel.model.bindTools(allTools);
        const messages: BaseMessage[] = [
          new SystemMessage(TOOL_PLANNER_PROMPT),
          new HumanMessage(
            `Afirmações para checar:\n${JSON.stringify(claimsSummary, null, 2)}`,
          ),
        ];

        for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
          const aiMessage = (await modelWithTools.invoke(
            messages,
          )) as AIMessage;
          messages.push(aiMessage);

          const pendingCalls = aiMessage.tool_calls ?? [];
          if (pendingCalls.length === 0) {
            break;
          }

          for (const call of pendingCalls) {
            const toolInstance = toolsByName.get(call.name);
            const args = (call.args ?? {}) as Record<string, unknown>;

            if (!toolInstance) {
              messages.push(
                new ToolMessage({
                  tool_call_id: call.id ?? call.name,
                  content: JSON.stringify({
                    ok: false,
                    error: `Unknown tool "${call.name}"`,
                  }),
                }),
              );
              continue;
            }

            try {
              const rawOutput = await toolInstance.invoke(args);
              const outputStr =
                typeof rawOutput === 'string'
                  ? rawOutput
                  : JSON.stringify(rawOutput);

              collectedToolOutputs.push({
                toolName: call.name,
                args,
                output: outputStr.slice(0, 4_000),
              });
              messages.push(
                new ToolMessage({
                  tool_call_id: call.id ?? call.name,
                  content: outputStr.slice(0, 4_000),
                }),
              );
            } catch (error) {
              const errMsg =
                error instanceof Error ? error.message : String(error);
              messages.push(
                new ToolMessage({
                  tool_call_id: call.id ?? call.name,
                  content: JSON.stringify({ ok: false, error: errMsg }),
                }),
              );
            }
          }
        }
      }

      if (collectedToolOutputs.length === 0) {
        return {};
      }

      const structuredModel = this.fastModel.model.withStructuredOutput(
        officialSourcesOutputSchema,
      );

      const parsed = await structuredModel.invoke([
        new SystemMessage(SYNTHESIS_PROMPT),
        new HumanMessage(
          JSON.stringify(
            {
              claims: claimsSummary,
              toolResults: collectedToolOutputs,
            },
            null,
            2,
          ),
        ),
      ]);

      const updatedAssessments: Record<number, ClaimVerdictSummary> = {};
      const evidences: CollectedEvidence[] = [];

      for (const assessment of parsed.assessments) {
        const existing = state.claimAssessments[assessment.claimIndex];
        const shouldKeepExisting =
          existing &&
          (existing.verdict === 'CONTRADICTED' ||
            existing.verdict === 'VERIFIED') &&
          assessment.verdict === 'INSUFFICIENT_EVIDENCE';

        if (!shouldKeepExisting) {
          updatedAssessments[assessment.claimIndex] = {
            claimIndex: assessment.claimIndex,
            verdict: assessment.verdict,
            confidence: assessment.confidence,
            summary: assessment.summary,
          };
        }

        for (const item of assessment.evidences) {
          evidences.push({
            claimIndex: item.claimIndex,
            sourceType: item.sourceType,
            sourceName: item.sourceName,
            sourceRef: item.sourceRef,
            excerpt: item.excerpt,
            supportsClaim: item.supportsClaim,
            contradictionDetected: item.contradictionDetected,
          });
        }
      }

      return { claimAssessments: updatedAssessments, evidences };
    } catch (error) {
      this.logger.error(
        `Official sources check failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return {};
    }
  }
}
