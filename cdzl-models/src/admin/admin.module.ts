import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../channels/channel.entity';
import { Token } from '../tokens/token.entity';
import { Log } from '../logs/log.entity';
import { Rate } from '../rates/rate.entity';
import { Coupon } from '../coupons/coupon.entity';
import { Invite } from '../invites/invite.entity';
import { Webhook } from '../webhooks/webhook.entity';
import { AdminService } from './admin.service';
import { AdminController } from './admin.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Channel, Token, Log, Rate, Coupon, Invite, Webhook])],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
