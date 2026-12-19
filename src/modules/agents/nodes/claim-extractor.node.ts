import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { Inject, Injectable } from '@nestjs/common';
import type {
  VerificationGraphState,
  VerificationGraphUpdate,
} from '../graph/verification.state.js';
import { type AgentChatModel, FAST_CHAT_MODEL } from '../llm.provider.js';
import { extractedClaimsOutputSchema } from '../schemas/agent-outputs.schema.js';
import {
  buildAgentRunTelemetry,
  extractTokenUsage,
} from '../telemetry.util.js';

const EXTRACTOR_SYSTEM_PROMPT = `Você é o Agente Extrator de uma redação jornalística profissional (estilo Globo/G1).
Sua tarefa é ler o material bruto enviado por um repórter e isolar APENAS afirmações factuais verificáveis (declarações atribuídas, números, datas, valores, decisões públicas, fatos históricos).
Regras estritas:
- Ignore opiniões puras ou adjetivos subjetivos sem fato verificável.
- Separe frases compostas em afirmações atômicas e claras.
- Extraia entidades (pessoas, órgãos, empresas), datas, números e a citação literal (sourceQuote) do texto original.
- Nunca invente informações que não estejam no material recebido.`;

@Injectable()
export class ClaimExtractorNode {
  constructor(
    @Inject(FAST_CHAT_MODEL)
    private readonly fastModel: AgentChatModel,
  ) {}

  async execute(
    state: VerificationGraphState,
  ): Promise<VerificationGraphUpdate> {
    const startedAt = Date.now();

    try {
      const structuredModel = this.fastModel.model.withStructuredOutput(
        extractedClaimsOutputSchema,
        { includeRaw: true },
      );

      const response = await structuredModel.invoke([
        new SystemMessage(EXTRACTOR_SYSTEM_PROMPT),
        new HumanMessage(
          `Título da pauta: ${state.title}\n\nMaterial bruto:\n${state.rawText}`,
        ),
      ]);

      const { promptTokens, completionTokens } = extractTokenUsage(
        response.raw,
      );

      return {
        claims: response.parsed.claims,
        agentRuns: [
          buildAgentRunTelemetry({
            agentName: 'EXTRACTOR',
            model: this.fastModel.modelName,
            status: 'SUCCESS',
            startedAt,
            promptTokens,
            completionTokens,
          }),
        ],
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      return {
        claims: [],
        agentRuns: [
          buildAgentRunTelemetry({
            agentName: 'EXTRACTOR',
            model: this.fastModel.modelName,
            status: 'FAILED',
            startedAt,
            errorMessage,
          }),
        ],
      };
    }
  }
}
