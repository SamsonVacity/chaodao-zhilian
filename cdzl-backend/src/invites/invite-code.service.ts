import { Injectable, BadRequestException, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThanOrEqual } from 'typeorm';
import { InviteCode } from './invite-code.entity';
import { CreateInviteCodeDto, UpdateInviteCodeDto } from './dto/invite-code.dto';

@Injectable()
export class InviteCodeService {
  private readonly logger = new Logger(InviteCodeService.name);

  constructor(
    @InjectRepository(InviteCode)
    private readonly repo: Repository<InviteCode>,
  ) {}

  private generateCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 8; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  async findAll(params?: { page?: number; pageSize?: number; isActive?: boolean }) {
    const page = params?.page || 1;
    const pageSize = Math.min(params?.pageSize || 20, 100);
    const qb = this.repo.createQueryBuilder('invite');
    if (params?.isActive !== undefined) {
      qb.andWhere('invite.isActive = :isActive', { isActive: params.isActive });
    }
    qb.orderBy('invite.id', 'DESC').skip((page - 1) * pageSize).take(pageSize);
    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, pageSize };
  }

  async create(dto: CreateInviteCodeDto, createdBy?: string): Promise<InviteCode> {
    let code = dto.code?.trim().toUpperCase();
    if (!code) {
      // 自动生成，确保唯一
      let attempts = 0;
      do {
        code = this.generateCode();
        attempts++;
      } while (await this.repo.findOne({ where: { code } }) && attempts < 10);
    } else {
      const existing = await this.repo.findOne({ where: { code } });
      if (existing) throw new BadRequestException('邀请码已存在');
    }

    const invite = this.repo.create({
      code,
      createdBy: createdBy || null,
      maxUses: dto.maxUses ?? 1,
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      remark: dto.remark || null,
    } as InviteCode);
    const saved = await this.repo.save(invite);
    this.logger.log(`创建邀请码: ${code} (创建者: ${createdBy || 'system'})`);
    return saved;
  }

  async update(id: number, dto: UpdateInviteCodeDto): Promise<InviteCode> {
    const invite = await this.repo.findOne({ where: { id } });
    if (!invite) throw new NotFoundException(`邀请码 #${id} 不存在`);
    if (dto.isActive !== undefined) invite.isActive = dto.isActive;
    if (dto.maxUses !== undefined) invite.maxUses = dto.maxUses;
    if (dto.expiresAt !== undefined) invite.expiresAt = (dto.expiresAt ? new Date(dto.expiresAt) : null) as any;
    if (dto.remark !== undefined) invite.remark = dto.remark;
    return this.repo.save(invite);
  }

  async remove(id: number): Promise<void> {
    const invite = await this.repo.findOne({ where: { id } });
    if (!invite) throw new NotFoundException(`邀请码 #${id} 不存在`);
    await this.repo.remove(invite);
    this.logger.log(`删除邀请码: ${invite.code}`);
  }

  async validate(code: string): Promise<InviteCode> {
    const invite = await this.repo.findOne({ where: { code: code.toUpperCase() } });
    if (!invite) throw new BadRequestException('邀请码无效');
    if (!invite.isActive) throw new BadRequestException('邀请码已停用');
    if (invite.expiresAt && invite.expiresAt < new Date()) {
      throw new BadRequestException('邀请码已过期');
    }
    if (invite.maxUses > 0 && invite.usedCount >= invite.maxUses) {
      throw new BadRequestException('邀请码使用次数已用尽');
    }
    return invite;
  }

  async incrementUsage(code: string): Promise<void> {
    await this.repo
      .createQueryBuilder()
      .update(InviteCode)
      .set({
        usedCount: () => 'usedCount + 1',
        lastUsedAt: () => 'NOW()',
      })
      .where('code = :code', { code })
      .execute();
  }
}
