import { IsString, IsOptional, IsUUID, IsInt, Min, Max, IsNotEmpty } from 'class-validator';

export class CreateCharacterRelationDto {
  @IsUUID() @IsNotEmpty() characterId: string;
  @IsUUID() @IsNotEmpty() targetCharacterId: string;
  @IsString() @IsNotEmpty() targetName: string;
  @IsString() @IsNotEmpty() relationType: string;
  @IsString() @IsOptional() description?: string;
  @IsInt() @Min(0) @Max(100) @IsOptional() intimacy?: number;
}

export class UpdateCharacterRelationDto {
  @IsUUID() @IsOptional() targetCharacterId?: string;
  @IsString() @IsOptional() targetName?: string;
  @IsString() @IsOptional() relationType?: string;
  @IsString() @IsOptional() description?: string;
  @IsInt() @Min(0) @Max(100) @IsOptional() intimacy?: number;
}
