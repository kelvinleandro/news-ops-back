import { z } from 'zod';

export const CLAIM_VERDICTS = [
  'VERIFIED',
  'CONTRADICTED',
  'UNVERIFIED',
  'INSUFFICIENT_EVIDENCE',
] as const;
export type ClaimVerdict = (typeof CLAIM_VERDICTS)[number];

export const LEGAL_RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type LegalRiskLevel = (typeof LEGAL_RISK_LEVELS)[number];

export const EVIDENCE_SOURCE_TYPES = [
  'EDITORIAL_ARCHIVE',
  'OFFICIAL_API',
  'MCP_TOOL',
] as const;
export type EvidenceSourceType = (typeof EVIDENCE_SOURCE_TYPES)[number];

export const extractedClaimSchema = z.object({
  claimText: z.string().min(5),
  category: z.enum([
    'POLITICS',
    'ECONOMY',
    'PUBLIC_POLICY',
    'HEALTH',
    'INFRASTRUCTURE',
    'LEGAL',
    'OTHER',
  ]),
  entities: z.array(z.string()),
  dates: z.array(z.string()),
  numbers: z.array(z.string()),
  sourceQuote: z.string(),
});

export const extractedClaimsOutputSchema = z.object({
  claims: z.array(extractedClaimSchema).max(15),
});

export type ExtractedClaim = z.infer<typeof extractedClaimSchema>;
export type ExtractedClaimsOutput = z.infer<typeof extractedClaimsOutputSchema>;

export const archiveClaimAssessmentSchema = z.object({
  claimIndex: z.number().int().nonnegative(),
  verdict: z.enum(CLAIM_VERDICTS),
  confidence: z.number().min(0).max(1),
  contradictionDetected: z.boolean(),
  summary: z.string(),
  citedArticleIds: z.array(z.string()),
});

export const editorialMemoryOutputSchema = z.object({
  assessments: z.array(archiveClaimAssessmentSchema),
});

export type ArchiveClaimAssessment = z.infer<
  typeof archiveClaimAssessmentSchema
>;

export const externalEvidenceItemSchema = z.object({
  claimIndex: z.number().int().nonnegative(),
  sourceType: z.enum(['OFFICIAL_API', 'MCP_TOOL']),
  sourceName: z.string(),
  sourceRef: z.string(),
  excerpt: z.string(),
  supportsClaim: z.boolean().nullable(),
  contradictionDetected: z.boolean(),
});

export const officialSourcesAssessmentSchema = z.object({
  claimIndex: z.number().int().nonnegative(),
  verdict: z.enum(CLAIM_VERDICTS),
  confidence: z.number().min(0).max(1),
  summary: z.string(),
  evidences: z.array(externalEvidenceItemSchema),
});

export const officialSourcesOutputSchema = z.object({
  assessments: z.array(officialSourcesAssessmentSchema),
});

export type OfficialSourcesAssessment = z.infer<
  typeof officialSourcesAssessmentSchema
>;

export const legalFlagItemSchema = z.object({
  excerpt: z.string().min(1),
  riskType: z.enum([
    'DEFAMATION',
    'CALUMNY',
    'UNVERIFIED_ACCUSATION',
    'MISSING_RIGHT_OF_REPLY',
    'PRIVACY',
    'OTHER',
  ]),
  severity: z.enum(LEGAL_RISK_LEVELS),
  reason: z.string().min(5),
  requiresRightOfReply: z.boolean(),
});

export const legalRiskOutputSchema = z.object({
  overallRisk: z.enum(LEGAL_RISK_LEVELS),
  summary: z.string(),
  flags: z.array(legalFlagItemSchema),
});

export type LegalFlagItem = z.infer<typeof legalFlagItemSchema>;
export type LegalRiskOutput = z.infer<typeof legalRiskOutputSchema>;
