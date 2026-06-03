import { Module } from '@nestjs/common';
import { ModelKeysClientService } from './model-keys-client.service';

@Module({
  providers: [ModelKeysClientService],
  exports: [ModelKeysClientService],
})
export class ModelKeysClientModule {}
