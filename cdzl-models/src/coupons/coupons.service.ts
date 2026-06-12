import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Coupon, CouponStatus, CouponType } from './coupon.entity';
import { CreateCouponDto, BatchCreateCouponDto } from './dto/coupon.dto';

@Injectable()
export class CouponsService {
  private readonly logger = new Logger(CouponsService.name);

  constructor(
    @InjectRepository(Coupon)
    private readonly couponRepo: Repository<Coupon>,
  ) {}

  async findAll(params?: { page?: number; pageSize?: number; status?: number }) {
    const page = params?.page || 1;
    const pageSize = Math.min(params?.pageSize || 20, 100);
    const qb = this.couponRepo.createQueryBuilder('coupon');
    if (params?.status !== undefined) {
      qb.andWhere('coupon.status = :status', { status: params.status });
    }
    qb.orderBy('coupon.id', 'DESC').skip((page - 1) * pageSize).take(pageSize);
    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, pageSize };
  }

  async findOne(id: number): Promise<Coupon> {
    const coupon = await this.couponRepo.findOne({ where: { id } });
    if (!coupon) throw new NotFoundException(`优惠券 #${id} 不存在`);
    return coupon;
  }

  async findByCode(code: string): Promise<Coupon | null> {
    return this.couponRepo.findOne({ where: { code } });
  }

  /** 创建单张优惠券 */
  async create(dto: CreateCouponDto, createdBy?: number): Promise<Coupon> {
    const code = this.generateCode();
    const coupon = this.couponRepo.create({
      code,
      type: dto.type || CouponType.AMOUNT,
      value: dto.value ?? 100,
      maxUse: dto.maxUse ?? 1,
      expiredTime: dto.expiredTime ?? -1,
      remark: dto.remark ?? null,
      createdBy: createdBy ?? null,
      status: CouponStatus.ACTIVE,
    } as Coupon);
    return this.couponRepo.save(coupon as Coupon);
  }

  /** 批量生成优惠券 */
  async batchCreate(dto: BatchCreateCouponDto, createdBy?: number): Promise<Coupon[]> {
    const coupons: Coupon[] = [];
    for (let i = 0; i < dto.count; i++) {
      const code = this.generateCode();
      coupons.push(
        this.couponRepo.create({
          code,
          type: dto.type || CouponType.AMOUNT,
          value: dto.value ?? 100,
          maxUse: dto.maxUse ?? 1,
          expiredTime: dto.expiredTime ?? -1,
          remark: dto.remark ?? null,
          createdBy: createdBy ?? null,
          status: CouponStatus.ACTIVE,
        } as Coupon),
      );
    }
    const saved = await this.couponRepo.save(coupons);
    this.logger.log(`批量生成优惠券: ${saved.length} 张`);
    return saved as Coupon[];
  }

  /**
   * 验证并兑换优惠券
   * 返回优惠券面值（可用于充值令牌）
   */
  async redeem(code: string): Promise<{ coupon: Coupon; value: number }> {
    const coupon = await this.findByCode(code);
    if (!coupon) {
      throw new BadRequestException('优惠券码不存在');
    }

    // 状态检查
    if (coupon.status !== CouponStatus.ACTIVE) {
      const statusNames: Record<number, string> = {
        [CouponStatus.USED]: '已用完',
        [CouponStatus.EXPIRED]: '已过期',
        [CouponStatus.DISABLED]: '已禁用',
      };
      throw new BadRequestException(`优惠券${statusNames[coupon.status] || '不可用'}`);
    }

    // 过期检查
    if (coupon.expiredTime !== -1 && coupon.expiredTime < Math.floor(Date.now() / 1000)) {
      coupon.status = CouponStatus.EXPIRED;
      await this.couponRepo.save(coupon);
      throw new BadRequestException('优惠券已过期');
    }

    // 使用次数检查
    if (coupon.maxUse > 0 && coupon.usedCount >= coupon.maxUse) {
      coupon.status = CouponStatus.USED;
      await this.couponRepo.save(coupon);
      throw new BadRequestException('优惠券已用完');
    }

    // 标记使用
    coupon.usedCount += 1;
    if (coupon.maxUse > 0 && coupon.usedCount >= coupon.maxUse) {
      coupon.status = CouponStatus.USED;
    }
    await this.couponRepo.save(coupon);

    this.logger.log(`优惠券兑换: ${code}, 面值 ${coupon.value}`);
    return { coupon, value: coupon.value };
  }

  async remove(id: number): Promise<void> {
    const coupon = await this.findOne(id);
    await this.couponRepo.remove(coupon);
  }

  /** 生成 8 位随机优惠券码 */
  private generateCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 8; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }
}
