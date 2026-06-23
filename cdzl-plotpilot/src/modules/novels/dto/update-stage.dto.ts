import { IsString, IsNotEmpty, MaxLength } from 'class-validator';

export class UpdateStageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  stage: string;
}
