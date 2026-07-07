import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Channel } from '../channels/channel.entity';
import { Webhook } from '../webhooks/webhook.entity';
import { MonitorService } from './monitor.service';
import { WebhooksService } from '../webhooks/webhooks.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Channel, Webhook])],
  providers: [MonitorService, WebhooksService],
  exports: [MonitorService, WebhooksService],
})
export class MonitorModule {}
