/**
 * 个人通知实体 — 「信差」的载体
 *
 * 与 announcements 的区别：公告是管理员对全站的广播；通知是系统对
 * 「某个用户」说「你的某个东西好了/坏了/该你动了」。每条通知带一个
 * link（站内深链，如 /drama/abc?tab=source），铃铛点击后直接跳到事发地。
 */
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('notifications')
export class Notification {
  @ApiProperty({ description: '通知 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '接收人用户 ID' })
  @Index()
  @Column({ type: 'uuid' })
  userId: string;

  /** task = 与用户自己的活儿有关（拆解完成/失败等）；system = 平台级事件 */
  @ApiProperty({ description: '类别 (task/system)' })
  @Column({ type: 'varchar', length: 20, default: 'task' })
  category: string;

  /** 事件类型，如 extract_done / extract_failed / extract_interrupted */
  @ApiProperty({ description: '事件类型' })
  @Column({ type: 'varchar', length: 50 })
  type: string;

  /** info / success / warning / error —— 前端用来选颜色和图标 */
  @ApiProperty({ description: '级别 (info/success/warning/error)' })
  @Column({ type: 'varchar', length: 10, default: 'info' })
  level: string;

  @ApiProperty({ description: '标题' })
  @Column({ type: 'varchar', length: 200 })
  title: string;

  @ApiProperty({ description: '正文（可为空）', nullable: true })
  @Column({ type: 'text', nullable: true })
  body: string | null;

  /** 站内深链，如 /drama/abc?tab=source；为空则点击只标已读 */
  @ApiProperty({ description: '点击跳转的站内链接', nullable: true })
  @Column({ type: 'varchar', length: 500, nullable: true })
  link: string | null;

  /** 附加数据（章数、章号等），各事件类型自定 */
  @ApiProperty({ description: '附加数据', nullable: true })
  @Column({ type: 'simple-json', nullable: true })
  meta: Record<string, any> | null;

  /**
   * 幂等键：同一事件重复推送（sidecar 重试、服务重启后重判）时靠它去重。
   * 形如 extract-done:<pid>:<started_at>。为空表示不去重。
   */
  @ApiProperty({ description: '幂等去重键', nullable: true })
  @Index()
  @Column({ type: 'varchar', length: 200, nullable: true })
  dedupeKey: string | null;

  @ApiProperty({ description: '已读时间', nullable: true })
  // 必须显式指定类型：`Date | null` 联合类型无法被反射推断，
  // TypeORM 会报 Data type "Object" ... not supported 并拒绝启动
  @Column({ type: 'timestamp', nullable: true })
  readAt: Date | null;

  @ApiProperty({ description: '创建时间' })
  @CreateDateColumn()
  createdAt: Date;
}