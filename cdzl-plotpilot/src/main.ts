import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // 全局前缀 /api/v1/plot
  app.setGlobalPrefix('api/v1/plot');

  // CORS 允许所有来源
  app.enableCors({
    origin: '*',
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // 全局异常过滤器
  app.useGlobalFilters(new HttpExceptionFilter());

  const port = process.env.PORT || 18005;
  await app.listen(port);
  console.log(`PlotPilot is running on http://localhost:${port}`);
  console.log(`API prefix: /api/v1/plot`);
}

bootstrap();
