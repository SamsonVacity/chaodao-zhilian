import { IsString, IsNotEmpty } from 'class-validator';

export class MicroBeatsDto {
  @IsString()
  @IsNotEmpty()
  beats: string;
}
