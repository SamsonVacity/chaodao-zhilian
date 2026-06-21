import { IsString, IsOptional, IsUUID, IsNotEmpty } from 'class-validator';

export class CreateWorldSettingDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() name: string;
  @IsString() @IsOptional() category?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() rules?: string;
  @IsString() @IsOptional() history?: string;
}

export class UpdateWorldSettingDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() category?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() rules?: string;
  @IsString() @IsOptional() history?: string;
  @IsString() @IsOptional() status?: string;
}
