import { IsString, IsOptional, IsNumber, IsInt, Min, Max } from 'class-validator';

export class UpdateLlmProfileDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsOptional()
  @IsString()
  presetKey?: string;

  @IsOptional()
  @IsString()
  protocol?: string;

  @IsOptional()
  @IsString()
  baseUrl?: string;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2)
  temperature?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxTokens?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  timeoutSeconds?: number;

  @IsOptional()
  @IsString()
  extraHeaders?: string;

  @IsOptional()
  @IsString()
  extraQuery?: string;

  @IsOptional()
  @IsString()
  extraBody?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsInt()
  useLegacyChatCompletions?: number;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}
