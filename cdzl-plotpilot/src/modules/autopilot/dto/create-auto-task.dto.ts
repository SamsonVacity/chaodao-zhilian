import { IsString, IsOptional, IsUUID, IsInt, IsBoolean, IsNotEmpty } from 'class-validator';

export class CreateAutoTaskDto {
  @IsUUID() @IsNotEmpty() novelId: string;
  @IsString() @IsNotEmpty() name: string;
  @IsString() @IsOptional() task_type?: string;
  @IsString() @IsOptional() cronExpression?: string;
  @IsString() @IsOptional() promptNodeKey?: string;
  @IsInt() @IsOptional() promptVersion?: number;
  @IsString() @IsOptional() taskParams?: string;
  @IsString() @IsOptional() trigger?: string;
  @IsBoolean() @IsOptional() isActive?: boolean;
}

export class UpdateAutoTaskDto {
  @IsString() @IsOptional() name?: string;
  @IsString() @IsOptional() task_type?: string;
  @IsString() @IsOptional() cronExpression?: string;
  @IsString() @IsOptional() promptNodeKey?: string;
  @IsInt() @IsOptional() promptVersion?: number;
  @IsString() @IsOptional() taskParams?: string;
  @IsString() @IsOptional() trigger?: string;
  @IsBoolean() @IsOptional() isActive?: boolean;
  @IsString() @IsOptional() status?: string;
}
