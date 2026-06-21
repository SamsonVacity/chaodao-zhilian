import { IsString, IsOptional, IsUUID, IsNotEmpty } from 'class-validator';
export class CreateGenerationTemplateDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() name: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() category?: string;
  @IsString() @IsOptional() systemPrompt?: string;
  @IsString() @IsOptional() userTemplate?: string;
  @IsString() @IsOptional() variables?: string;
}

export class UpdateGenerationTemplateDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() category?: string;
  @IsString() @IsOptional() systemPrompt?: string;
  @IsString() @IsOptional() userTemplate?: string;
  @IsString() @IsOptional() variables?: string;
}
