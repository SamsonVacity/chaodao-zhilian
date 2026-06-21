import { IsString, IsOptional, IsUUID, IsInt, Min, Max, IsNotEmpty } from 'class-validator';

export class CreateCharacterDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() name: string;
  @IsString() @IsOptional() role?: string;
  @IsInt() @Min(0) @Max(9999) @IsOptional() age?: number;
  @IsString() @IsOptional() gender?: string;
  @IsString() @IsOptional() appearance?: string;
  @IsString() @IsOptional() personality?: string;
  @IsString() @IsOptional() background?: string;
  @IsString() @IsOptional() motivation?: string;
  @IsString() @IsOptional() arc?: string;
  @IsString() @IsOptional() voiceStyle?: string;
}

export class UpdateCharacterDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() role?: string;
  @IsInt() @Min(0) @Max(9999) @IsOptional() age?: number;
  @IsString() @IsOptional() gender?: string;
  @IsString() @IsOptional() appearance?: string;
  @IsString() @IsOptional() personality?: string;
  @IsString() @IsOptional() background?: string;
  @IsString() @IsOptional() motivation?: string;
  @IsString() @IsOptional() arc?: string;
  @IsString() @IsOptional() voiceStyle?: string;
  @IsString() @IsOptional() status?: string;
}
