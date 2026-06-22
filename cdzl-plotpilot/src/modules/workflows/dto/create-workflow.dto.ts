import {
  IsString,
  IsOptional,
  IsArray,
  IsObject,
  IsBoolean,
  MaxLength,
  IsNotEmpty,
} from 'class-validator';

export class CreateWorkflowDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  @MaxLength(50)
  workflowType?: string;

  @IsArray()
  @IsOptional()
  steps?: any[];

  @IsObject()
  @IsOptional()
  triggers?: any;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsObject()
  @IsOptional()
  config?: any;
}
