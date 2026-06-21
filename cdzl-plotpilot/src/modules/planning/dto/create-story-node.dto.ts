import { IsString, IsOptional, IsUUID, IsInt, IsNotEmpty } from 'class-validator';

export class CreateStoryNodeDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() title: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() type?: string;
  @IsUUID() @IsOptional() parentId?: string;
  @IsInt() @IsOptional() sortOrder?: number;
  @IsInt() @IsOptional() depth?: number;
}

export class UpdateStoryNodeDto {
  @IsString() @IsOptional() title?: string;
  @IsString() @IsOptional() type?: string;
  @IsUUID() @IsOptional() parentId?: string;
  @IsString() @IsOptional() description?: string;
  @IsInt() @IsOptional() sortOrder?: number;
  @IsInt() @IsOptional() depth?: number;
  @IsString() @IsOptional() status?: string;
}
