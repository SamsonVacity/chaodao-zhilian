import { IsString, IsOptional, IsUUID, IsBoolean, IsNotEmpty } from 'class-validator';

export class CreateAutoScheduleDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() name: string;
  @IsString() @IsNotEmpty() cronExpression: string;
  @IsString() @IsOptional() task_type?: string;
  @IsString() @IsOptional() taskParams?: string;
  @IsBoolean() @IsOptional() isActive?: boolean;
}

export class UpdateAutoScheduleDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() cronExpression?: string;
  @IsString() @IsOptional() task_type?: string;
  @IsString() @IsOptional() taskParams?: string;
  @IsBoolean() @IsOptional() isActive?: boolean;
}
