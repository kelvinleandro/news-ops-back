import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import type { LegalRiskLevel } from '../../agents/schemas/agent-outputs.schema.js';
import { Verification } from './verification.entity.js';

@Entity({ name: 'legal_flags' })
export class LegalFlag {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('idx_legal_flags_verification_id')
  @Column({ name: 'verification_id', type: 'uuid' })
  verificationId: string;

  @ManyToOne(() => Verification, (verification) => verification.legalFlags, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'verification_id' })
  verification: Relation<Verification>;

  @Column({ type: 'text' })
  excerpt: string;

  @Column({ name: 'risk_type', type: 'varchar', length: 48 })
  riskType: string;

  @Column({ type: 'varchar', length: 16 })
  severity: LegalRiskLevel;

  @Column({ type: 'text' })
  reason: string;

  @Column({
    name: 'requires_right_of_reply',
    type: 'boolean',
    default: false,
  })
  requiresRightOfReply: boolean;
}
