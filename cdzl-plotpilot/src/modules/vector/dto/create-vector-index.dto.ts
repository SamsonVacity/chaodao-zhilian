import { IsString, IsOptional, IsUUID, IsInt, IsBoolean, IsNotEmpty } from 'class-validator';

export class CreateVectorIndexDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() name: string;
  @IsString() @IsOptional() source_type?: string;
  @IsString() @IsOptional() engine?: string;
  @IsInt() @IsOptional() dimensions?: number;
  @IsString() @IsOptional() model?: string;
  @IsBoolean() @IsOptional() isActive?: boolean;
}

export class UpdateVectorIndexDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() engine?: string;
  @IsString() @IsOptional() model?: string;
  @IsBoolean() @IsOptional() isActive?: boolean;
}
