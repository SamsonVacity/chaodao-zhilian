import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('ssh_keys')
export class SshKey {
  @ApiProperty({ description: '密钥 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '密钥名称' })
  @Column({ type: 'varchar', length: 100 })
  name: string;

  @ApiProperty({ description: '密钥类型', enum: ['ed25519', 'rsa'] })
  @Column({ type: 'varchar', length: 20, default: 'ed25519' })
  type: string;

  @ApiProperty({ description: '公钥内容' })
  @Column({ type: 'text' })
  publicKey: string;

  @Column({ type: 'text', nullable: true, select: false })
  privateKeyEncrypted: string;

  @ApiProperty({ description: '密钥指纹' })
  @Column({ type: 'varchar', length: 128, nullable: true })
  fingerprint: string;

  @ApiProperty({ description: '创建时间' })
  @CreateDateColumn()
  createdAt: Date;
}
