import { IsUUID, IsNotEmpty } from 'class-validator';

export class HardResetDto {
  @IsUUID() @IsNotEmpty()
  checkpointId: string;
}
