import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Category } from '../../categories/entities/category.entity';

export enum ProductStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
  ARCHIVED = 'archived',
}

@Entity('products')
export class Product {
  @ApiProperty({ description: '产品 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '产品名称' })
  @Index()
  @Column({ type: 'varchar', length: 200 })
  name: string;

  @ApiPropertyOptional({ description: '产品描述' })
  @Column({ type: 'text', nullable: true })
  description: string;

  @ApiProperty({ description: '产品编号' })
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 100, unique: true })
  sku: string;

  @ApiProperty({ description: '产品状态', enum: ProductStatus })
  @Column({
    type: 'varchar',
    length: 20,
    default: ProductStatus.DRAFT,
  })
  status: ProductStatus;

  @ApiPropertyOptional({ description: '产品价格' })
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  price: number;

  @ApiPropertyOptional({ description: '产品图片 URL' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  imageUrl: string;

  @ApiPropertyOptional({ description: '排序权重' })
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @ApiProperty({ description: '所属分类 ID' })
  @Column({ type: 'uuid', nullable: true })
  categoryId: string;

  @ApiPropertyOptional({ description: '所属分类' })
  @ManyToOne(() => Category, (category) => category.products, {
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'categoryId' })
  category: Category;

  @ApiProperty({ description: '创建人 ID' })
  @Column({ type: 'uuid' })
  createdBy: string;

  @ApiProperty({ description: '创建时间' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ description: '更新时间' })
  @UpdateDateColumn()
  updatedAt: Date;
}