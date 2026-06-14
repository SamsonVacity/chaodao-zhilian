import { Controller, Get, Post, Delete, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CouponsService } from './coupons.service';
import { Coupon, CouponStatus } from './coupon.entity';
import { CreateCouponDto, BatchCreateCouponDto, RedeemCouponDto } from './dto/coupon.dto';
import { JwtAuthGuard, Roles } from '../common/guards/jwt-auth.guard';

@ApiTags('优惠券管理')
@Controller('api/v1/models/coupons')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@Roles('admin', 'maintainer')
export class CouponsController {
  constructor(
    private readonly couponsService: CouponsService,
    @InjectRepository(Coupon) private readonly couponRepo: Repository<Coupon>,
  ) {}

  @Get('stats')
  @ApiOperation({ summary: '优惠券统计' })
  async getStats() {
    const total = await this.couponRepo.count();
    const unused = await this.couponRepo.count({ where: { status: CouponStatus.ACTIVE } });
    const used = await this.couponRepo.count({ where: { status: CouponStatus.USED } });
    const expired = await this.couponRepo.count({ where: { status: CouponStatus.EXPIRED } });
    return { total, unused, used, expired };
  }

  @Get()
  @ApiOperation({ summary: '优惠券列表' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'pageSize', required: false })
  @ApiQuery({ name: 'status', required: false })
  findAll(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('status') status?: string,
  ) {
    return this.couponsService.findAll({
      page: page ? parseInt(page) : 1,
      pageSize: pageSize ? parseInt(pageSize) : 20,
      status: status ? parseInt(status) : undefined,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: '优惠券详情' })
  findOne(@Param('id') id: number) {
    return this.couponsService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: '创建单张优惠券' })
  create(@Body() dto: CreateCouponDto) {
    return this.couponsService.create(dto);
  }

  @Post('batch')
  @ApiOperation({ summary: '批量生成优惠券' })
  batchCreate(@Body() dto: BatchCreateCouponDto) {
    return this.couponsService.batchCreate(dto);
  }

  @Post('redeem')
  @ApiOperation({ summary: '兑换优惠券' })
  redeem(@Body() dto: RedeemCouponDto) {
    return this.couponsService.redeem(dto.code);
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除优惠券' })
  remove(@Param('id') id: number) {
    return this.couponsService.remove(id);
  }
}
