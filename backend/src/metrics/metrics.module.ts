import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MetricsController } from './metrics.controller';
import { MetricsService } from './metrics.service';
import { MetricsGateway } from './gateways/metrics.gateway';
import { ServerMetric } from './entities/server-metric.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ServerMetric])],
  controllers: [MetricsController],
  providers: [MetricsService, MetricsGateway],
  exports: [MetricsService, MetricsGateway],
})
export class MetricsModule {}