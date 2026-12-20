import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  VerificationGraphState,
  VerificationGraphUpdate,
} from '../graph/verification.state.js';
import { type AgentChatModel, STRONG_CHAT_MODEL } from '../llm.provider.js';
import { legalRiskOutputSchema } from '../schemas/agent-outputs.schema.js';

const LEGAL_RISK_SYSTEM_PROMPT = `Você é o Agente de Risco Jurídico Editorial de uma grande redação jornalística brasileira.
Analise o texto bruto, as afirmações extraídas e as evidências obtidas pelo acervo e por fontes oficiais.
Identifique riscos de:
- Calúnia (imputar crime sem condenação ou prova oficial),
- Difamação ou acusação grave sem comprovação,
- Ausência de "outro lado" (direito de resposta / ouvir o citado antes da publicação),
- Exposição indevida de privacidade.
Classifique overallRisk como:
- HIGH: acusação grave/crime sem prova, contradição severa sem resposta ou alto risco de processo judicial (exigirá aprovação de EDITOR).
- MEDIUM: afirmações sensíveis que precisam de ajuste de redação ou pedido de posicionamento.
- LOW: conteúdo factual sem acusações sensíveis relevantes.`;

@Injectable()
export class LegalRiskNode {
  private readonly logger = new Logger(LegalRiskNode.name);

  constructor(
    @Inject(STRONG_CHAT_MODEL)
    private readonly strongModel: AgentChatModel,
  ) {}

  async execute(
    state: VerificationGraphState,
  ): Promise<VerificationGraphUpdate> {
    try {
      const structuredModel = this.strongModel.model.withStructuredOutput(
        legalRiskOutputSchema,
      );

      const parsed = await structuredModel.invoke([
        new SystemMessage(LEGAL_RISK_SYSTEM_PROMPT),
        new HumanMessage(
          JSON.stringify(
            {
              title: state.title,
              rawText: state.rawText,
              claims: state.claims,
              claimAssessments: state.claimAssessments,
              evidences: state.evidences,
            },
            null,
            2,
          ),
        ),
      ]);

      return { legalRisk: parsed };
    } catch (error) {
      this.logger.error(
        `Legal risk assessment failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return {
        legalRisk: {
          overallRisk: 'MEDIUM',
          summary:
            'Falha na avaliação automatizada de risco jurídico; recomenda-se revisão manual.',
          flags: [],
        },
      };
    }
  }
}
