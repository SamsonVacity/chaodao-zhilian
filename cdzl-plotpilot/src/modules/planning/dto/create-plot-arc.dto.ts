import { IsString, IsOptional, IsUUID, IsNotEmpty } from 'class-validator';

export class CreatePlotArcDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() name: string;
  @IsString() @IsOptional() type?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() phases?: string;
}

export class UpdatePlotArcDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() type?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() phases?: string;
  @IsString() @IsOptional() status?: string;
}
