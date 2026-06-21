import { IsString, IsOptional, IsUUID, IsInt, IsNotEmpty } from 'class-validator';

export class CreatePlotPointDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() title: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() type?: string;
  @IsUUID() @IsOptional() storylineId?: string;
  @IsUUID() @IsOptional() chapterId?: string;
  @IsInt() @IsOptional() sortOrder?: number;
}

export class UpdatePlotPointDto {
  @IsString() @IsOptional() title?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() type?: string;
  @IsUUID() @IsOptional() storylineId?: string;
  @IsUUID() @IsOptional() chapterId?: string;
  @IsInt() @IsOptional() sortOrder?: number;
  @IsString() @IsOptional() status?: string;
}
