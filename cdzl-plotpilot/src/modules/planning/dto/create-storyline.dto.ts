import { IsString, IsOptional, IsUUID, IsNotEmpty } from 'class-validator';

export class CreateStorylineDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() name: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() color?: string;
}

export class UpdateStorylineDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() color?: string;
  @IsString() @IsOptional() status?: string;
}
