import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // 全局前缀
  app.setGlobalPrefix('api/v1');

  // 全局验证管道
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));

  // CORS
  app.enableCors({
    origin: ['http://localhost:5173', 'http://localhost:8080', 'https://www.cdzl.cloud'],
    credentials: true,
  });

  // Swagger
  const config = new DocumentBuilder()
    .setTitle('云织梦 API')
    .setDescription('CloudWeave - AI 小说流水生产线')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  const doc = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, doc);

  const port = process.env.APP_PORT || 3200;
  await app.listen(port);
  console.log(`✅ 云织梦后端已启动: http://localhost:${port}`);
  console.log(`📖 Swagger 文档: http://localhost:${port}/api/docs`);
}

bootstrap();
