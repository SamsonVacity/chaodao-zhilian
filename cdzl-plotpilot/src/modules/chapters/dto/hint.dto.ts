import { IsString, IsNotEmpty } from 'class-validator';

export class HintDto {
  @IsString()
  @IsNotEmpty()
  hint: string;
}
