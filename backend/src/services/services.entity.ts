import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('services')
export class Service {
  @ApiProperty({ description: '服务 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '服务标识名' })
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 100, unique: true })
  name: string;

  @ApiProperty({ description: '显示名称' })
  @Column({ type: 'varchar', length: 200, nullable: true })
  displayName: string;

  @ApiProperty({ description: '服务 URL' })
  @Column({ type: 'varchar', length: 500 })
  url: string;

  @ApiProperty({ description: '状态', enum: ['active', 'inactive', 'pending', 'error'] })
  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: string;

  @ApiProperty({ description: '健康检查 URL' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  healthCheckUrl: string;

  @Column({ type: 'timestamp', nullable: true })
  lastHealthCheck: Date;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
