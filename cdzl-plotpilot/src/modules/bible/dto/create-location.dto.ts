import { IsString, IsOptional, IsUUID, IsNotEmpty } from 'class-validator';

export class CreateLocationDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() name: string;
  @IsString() @IsOptional() type?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() atmosphere?: string;
  @IsString() @IsOptional() significance?: string;
}

export class UpdateLocationDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() type?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() atmosphere?: string;
  @IsString() @IsOptional() significance?: string;
  @IsString() @IsOptional() status?: string;
}
