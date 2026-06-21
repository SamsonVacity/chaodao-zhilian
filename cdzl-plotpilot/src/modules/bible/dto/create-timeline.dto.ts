import { IsString, IsOptional, IsUUID, IsInt, IsNotEmpty } from 'class-validator';

export class CreateTimelineDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() eventName: string;
  @IsString() @IsOptional() eventTime?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() chapterRef?: string;
  @IsInt() @IsOptional() sortOrder?: number;
}

export class UpdateTimelineDto {
  @IsString() @IsOptional() eventName?: string;
  @IsString() @IsOptional() eventTime?: string;
  @IsString() @IsOptional() description?: string;
  @IsString() @IsOptional() chapterRef?: string;
  @IsInt() @IsOptional() sortOrder?: number;
  @IsString() @IsOptional() status?: string;
}
