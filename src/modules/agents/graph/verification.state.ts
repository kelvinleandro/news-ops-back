import { Annotation } from '@langchain/langgraph';
import type {
  ClaimVerdict,
  EvidenceSourceType,
  ExtractedClaim,
  LegalRiskOutput,
} from '../schemas/agent-outputs.schema.js';
import type { AgentRunTelemetry } from '../telemetry.util.js';

export interface CollectedEvidence {
  claimIndex: number;
  sourceType: EvidenceSourceType;
  sourceName: string;
  sourceRef: string;
  excerpt: string;
  supportsClaim: boolean | null;
  contradictionDetected: boolean;
  metadata?: Record<string, unknown>;
}

export interface ClaimVerdictSummary {
  claimIndex: number;
  verdict: ClaimVerdict;
  confidence: number;
  summary: string;
}

export const VerificationStateAnnotation = Annotation.Root({
  verificationId: Annotation<string>(),
  title: Annotation<string>(),
  rawText: Annotation<string>(),
  claims: Annotation<ExtractedClaim[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  claimAssessments: Annotation<Record<number, ClaimVerdictSummary>>({
    reducer: (prev, next) => ({ ...prev, ...next }),
    default: () => ({}),
  }),
  evidences: Annotation<CollectedEvidence[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
  legalRisk: Annotation<LegalRiskOutput | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  agentRuns: Annotation<AgentRunTelemetry[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
});

export type VerificationGraphState = typeof VerificationStateAnnotation.State;
export type VerificationGraphUpdate = typeof VerificationStateAnnotation.Update;
