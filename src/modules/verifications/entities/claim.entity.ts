import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import type { ClaimVerdict } from '../../agents/schemas/agent-outputs.schema.js';
import { Evidence } from './evidence.entity.js';
import { Verification } from './verification.entity.js';

@Entity({ name: 'claims' })
export class Claim {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('idx_claims_verification_id')
  @Column({ name: 'verification_id', type: 'uuid' })
  verificationId: string;

  @ManyToOne(() => Verification, (verification) => verification.claims, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'verification_id' })
  verification: Relation<Verification>;

  @Column({ name: 'claim_text', type: 'text' })
  claimText: string;

  @Column({ type: 'varchar', length: 32 })
  category: string;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  entities: string[];

  @Column({ type: 'varchar', length: 32, default: 'INSUFFICIENT_EVIDENCE' })
  verdict: ClaimVerdict;

  @Column({ type: 'double precision', default: 0 })
  confidence: number;

  @Column({ type: 'text', default: '' })
  summary: string;

  @OneToMany(() => Evidence, (evidence) => evidence.claim)
  evidences: Relation<Evidence>[];
}
