import { IsBoolean, IsNotEmpty } from 'class-validator';

export class UpdateAutoApproveDto {
  @IsBoolean()
  @IsNotEmpty()
  mode: boolean;
}
