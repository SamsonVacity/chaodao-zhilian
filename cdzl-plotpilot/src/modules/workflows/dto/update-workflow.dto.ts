import {
  IsString,
  IsOptional,
  IsArray,
  IsObject,
  IsBoolean,
  MaxLength,
} from 'class-validator';

export class UpdateWorkflowDto {
  @IsString()
  @IsOptional()
  @MaxLength(255)
  name?: string;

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
