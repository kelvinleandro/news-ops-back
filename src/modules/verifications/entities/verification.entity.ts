import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import type { LegalRiskLevel } from '../../agents/schemas/agent-outputs.schema.js';
import { User } from '../../auth/entities/user.entity.js';
import { AgentRun } from './agent-run.entity.js';
import { AuditLog } from './audit-log.entity.js';
import { Claim } from './claim.entity.js';
import { LegalFlag } from './legal-flag.entity.js';

export const VERIFICATION_INPUT_TYPES = ['TEXT', 'PDF'] as const;
export type VerificationInputType = (typeof VERIFICATION_INPUT_TYPES)[number];

export const VERIFICATION_STATUSES = [
  'QUEUED',
  'EXTRACTING_CLAIMS',
  'CHECKING_ARCHIVE',
  'CHECKING_OFFICIAL_SOURCES',
  'ASSESSING_LEGAL_RISK',
  'AWAITING_REVIEW',
  'APPROVED',
  'CHANGES_REQUESTED',
  'REJECTED',
  'FAILED',
] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

@Entity({ name: 'verifications' })
export class Verification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ name: 'input_type', type: 'varchar', length: 10 })
  inputType: VerificationInputType;

  @Column({ name: 'raw_text', type: 'text' })
  rawText: string;

  @Column({ name: 'file_name', type: 'varchar', length: 255, nullable: true })
  fileName: string | null;

  @Index('idx_verifications_status')
  @Column({ type: 'varchar', length: 32, default: 'QUEUED' })
  status: VerificationStatus;

  @Column({
    name: 'overall_legal_risk',
    type: 'varchar',
    length: 16,
    nullable: true,
  })
  overallLegalRisk: LegalRiskLevel | null;

  @Column({ name: 'legal_summary', type: 'text', nullable: true })
  legalSummary: string | null;

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string | null;

  @Index('idx_verifications_created_by')
  @Column({ name: 'created_by', type: 'uuid' })
  createdBy: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  creator: Relation<User>;

  @OneToMany(() => Claim, (claim) => claim.verification)
  claims: Relation<Claim>[];

  @OneToMany(() => LegalFlag, (flag) => flag.verification)
  legalFlags: Relation<LegalFlag>[];

  @OneToMany(() => AgentRun, (run) => run.verification)
  agentRuns: Relation<AgentRun>[];

  @OneToMany(() => AuditLog, (log) => log.verification)
  auditLogs: Relation<AuditLog>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
