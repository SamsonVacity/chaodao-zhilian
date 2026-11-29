/**
 * 操作审计日志实体
 *
 * 对应表：audit_logs
 * 说明：记录所有管理操作，用于安全审计和问题追溯
 *
 * 记录分三层信息：
 *   1. 操作事实 —— 谁、什么时候、从哪个 IP / 用什么 UA、请求了哪个接口
 *   2. 请求结果 —— 成功或失败、HTTP 状态码、耗时、失败原因
 *   3. 业务语义 —— 对什么资源做了什么动作、变更前后的具体内容
 */
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

export enum AuditStatus {
  SUCCESS = 'success',
  FAILURE = 'failure',
}

export enum AuditSeverity {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

@Entity('audit_logs')
@Index('IDX_audit_createdAt', ['createdAt'])
@Index('IDX_audit_userId', ['userId'])
@Index('IDX_audit_action', ['action'])
@Index('IDX_audit_resource', ['resource'])
@Index('IDX_audit_status', ['status'])
@Index('IDX_audit_severity', ['severity'])
@Index('IDX_audit_requestId', ['requestId'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 操作人 UUID（可为空，用户删除后保留日志） */
  @Column({ type: 'uuid', nullable: true })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'userId' })
  user: User;

  /** 操作人名称快照（用户被删除后仍可追溯当时是谁操作的） */
  @Column({ type: 'varchar', length: 100, nullable: true })
  operatorName: string;

  /** 操作人角色快照 */
  @Column({ type: 'varchar', length: 50, nullable: true })
  operatorRole: string;

  /** 操作类型（如 create、update、delete、login、updateRole、revoke 等） */
  @Column({ type: 'varchar', length: 50 })
  action: string;

  /** 操作资源（如 user、role、service、permission、invite、announcement） */
  @Column({ type: 'varchar', length: 100 })
  resource: string;

  /** 操作资源 ID */
  @Column({ type: 'varchar', length: 100, nullable: true })
  resourceId: string;

  /** 操作对象的可读名称（用户名/角色名/公告标题等），便于直接展示而不必回查 */
  @Column({ type: 'varchar', length: 200, nullable: true })
  targetName: string;

  /** 操作详情（JSON 格式存储附加内容） */
  @Column({ type: 'json', nullable: true })
  details: any;

  /** 变更前快照（仅更新类操作） */
  @Column({ type: 'json', nullable: true })
  before: any;

  /** 变更后快照（仅更新类操作） */
  @Column({ type: 'json', nullable: true })
  after: any;

  /** 执行结果：success / failure */
  @Column({ type: 'varchar', length: 20, nullable: true, default: AuditStatus.SUCCESS })
  status: string;

  /** 风险等级：low / medium / high / critical */
  @Column({ type: 'varchar', length: 20, nullable: true, default: AuditSeverity.LOW })
  severity: string;

  /** HTTP 方法 */
  @Column({ type: 'varchar', length: 10, nullable: true })
  method: string;

  /** 请求路径（不含 query string） */
  @Column({ type: 'varchar', length: 300, nullable: true })
  path: string;

  /** HTTP 状态码 */
  @Column({ type: 'int', nullable: true })
  statusCode: number;

  /** 服务端处理耗时（毫秒） */
  @Column({ type: 'int', nullable: true })
  durationMs: number;

  /** 失败原因（异常消息） */
  @Column({ type: 'text', nullable: true })
  errorMessage: string;

  /** 请求追踪 ID，用于把同一请求的多条记录串起来 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  requestId: string;

  /** 操作人 IP 地址 */
  @Column({ type: 'varchar', length: 45, nullable: true })
  ip: string;

  /** 操作人浏览器 UA */
  @Column({ type: 'varchar', length: 500, nullable: true })
  userAgent: string;

  /** 操作来源：web / feishu / api */
  @Column({ type: 'varchar', length: 20, nullable: true, default: 'web' })
  source: string;

  /** 链式完整性校验值：sha256(上一条 hash + 本条关键字段)，用于发现日志被篡改或删除 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  integrityHash: string;

  /** 链式序号，保证校验时能严格按写入顺序重算 */
  @Column({ type: 'bigint', nullable: true })
  seq: string;

  @CreateDateColumn()
  createdAt: Date;
}
