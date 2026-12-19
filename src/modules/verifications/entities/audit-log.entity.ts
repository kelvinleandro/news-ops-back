import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { User, type UserRole } from '../../auth/entities/user.entity.js';
import { Verification } from './verification.entity.js';

export const AUDIT_ACTIONS = [
  'APPROVED',
  'REJECTED',
  'CHANGES_REQUESTED',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/**
 * Append-only immutable audit trail comparing AI snapshot vs. human decision.
 * Never update or delete rows from this table.
 */
@Entity({ name: 'audit_logs' })
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('idx_audit_logs_verification_id')
  @Column({ name: 'verification_id', type: 'uuid' })
  verificationId: string;

  @ManyToOne(() => Verification, (verification) => verification.auditLogs, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'verification_id' })
  verification: Relation<Verification>;

  @Column({ name: 'actor_id', type: 'uuid' })
  actorId: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'actor_id' })
  actor: Relation<User>;

  @Column({ name: 'actor_role', type: 'varchar', length: 20 })
  actorRole: UserRole;

  @Column({ type: 'varchar', length: 32 })
  action: AuditAction;

  @Column({ name: 'ai_snapshot', type: 'jsonb' })
  aiSnapshot: Record<string, unknown>;

  @Column({ name: 'human_decision', type: 'jsonb' })
  humanDecision: Record<string, unknown>;

  @Column({ type: 'text', default: '' })
  comment: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
