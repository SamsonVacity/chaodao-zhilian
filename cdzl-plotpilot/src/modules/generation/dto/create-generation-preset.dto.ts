import { IsString, IsOptional, IsUUID, IsNumber, IsInt, Min, Max, IsNotEmpty } from 'class-validator';
export class CreateGenerationPresetDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() name: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() model?: string;
  @IsNumber() @Min(0) @Max(2) @IsOptional() temperature?: number;
  @IsInt() @IsOptional() maxTokens?: number;
  @IsString() @IsOptional() promptNodeKey?: string;
  @IsString() @IsOptional() extraParams?: string;
}

export class UpdateGenerationPresetDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() model?: string;
  @IsNumber() @Min(0) @Max(2) @IsOptional() temperature?: number;
  @IsInt() @IsOptional() maxTokens?: number;
  @IsString() @IsOptional() promptNodeKey?: string;
  @IsString() @IsOptional() extraParams?: string;
}
