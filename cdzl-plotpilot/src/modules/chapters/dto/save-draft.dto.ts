import { IsString, IsNotEmpty, IsOptional, MaxLength } from 'class-validator';

export class SaveDraftDto {
  @IsString()
  @IsNotEmpty()
  content: string;

  @IsString()
  @IsOptional()
  @MaxLength(200)
  draft_name?: string;
}
