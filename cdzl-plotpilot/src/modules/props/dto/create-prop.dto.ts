import { IsString, IsOptional, IsUUID, IsNotEmpty, IsObject, IsArray } from 'class-validator';

export class CreatePropDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() name: string;
  @IsString() @IsOptional() propType?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() significance?: string;
  @IsUUID() @IsOptional() ownerCharacterId?: string;
  @IsUUID() @IsOptional() currentLocationId?: string;
  @IsString() @IsOptional() status?: string;
  @IsUUID() @IsOptional() firstAppearanceChapterId?: string;
  @IsObject() @IsOptional() properties?: Record<string, any>;
}

export class UpdatePropDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() propType?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() significance?: string;
  @IsUUID() @IsOptional() ownerCharacterId?: string;
  @IsUUID() @IsOptional() currentLocationId?: string;
  @IsString() @IsOptional() status?: string;
  @IsUUID() @IsOptional() firstAppearanceChapterId?: string;
  @IsObject() @IsOptional() properties?: Record<string, any>;
}

export class CreatePropEventDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsUUID() @IsOptional() chapterId?: string;
  @IsString() @IsNotEmpty() eventType: string;
  @IsString() @IsOptional() description?: string;
  @IsUUID() @IsOptional() fromCharacterId?: string;
  @IsUUID() @IsOptional() toCharacterId?: string;
  @IsUUID() @IsOptional() fromLocationId?: string;
  @IsUUID() @IsOptional() toLocationId?: string;
}
