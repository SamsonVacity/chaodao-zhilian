import { IsUUID, IsNotEmpty } from 'class-validator';

export class CheckoutDto {
  @IsUUID() @IsNotEmpty()
  checkpointId: string;
}
