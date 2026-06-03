import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Product } from '../../products/entities/product.entity';

@Entity('categories')
export class Category {
  @ApiProperty({ description: '分类 ID' })
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ApiProperty({ description: '分类名称' })
  @Index()
  @Column({ type: 'varchar', length: 100 })
  name: string;

  @ApiPropertyOptional({ description: '分类描述' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string;

  @ApiPropertyOptional({ description: '父分类 ID' })
  @Column({ type: 'uuid', nullable: true })
  parentId: string;

  @ApiProperty({ description: '排序权重' })
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @ApiProperty({ description: '是否启用' })
  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @ApiPropertyOptional({ description: '子分类' })
  @OneToMany(() => Category, (category) => category.parent)
  children: Category[];

  @ApiPropertyOptional({ description: '父分类' })
  @ManyToOne(() => Category, (category) => category.children, {
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'parentId' })
  parent: Category;

  @ApiPropertyOptional({ description: '产品列表' })
  @OneToMany(() => Product, (product) => product.category)
  products: Product[];

  @ApiProperty({ description: '创建时间' })
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty({ description: '更新时间' })
  @UpdateDateColumn()
  updatedAt: Date;
}