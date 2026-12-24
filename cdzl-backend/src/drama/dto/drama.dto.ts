/**
 * 短剧工坊 DTO
 *
 * 只校验"能挡住明显错误"的字段，不做过度约束：
 * 创作类接口的参数形态还在长，校验太死会挡住正常使用。
 * 但危险操作（删项目）必须显式确认，不能靠默认值蒙混过去。
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/** 简报：建项目时的一次性设定（语言、画幅、集数、时长等） */
export class DramaBriefDto {
  @ApiPropertyOptional({
    description: '作品语言（BCP-47 标签，官方工具会校验；中文写 zh-CN 而不是「中文」）',
    example: 'zh-CN',
  })
  @IsOptional()
  @IsString()
  language?: string;

  @ApiPropertyOptional({ description: '提示词语言', example: '中文' })
  @IsOptional()
  @IsString()
  prompt_language?: string;

  @ApiPropertyOptional({ description: '画幅比例', example: '9:16' })
  @IsOptional()
  @IsString()
  aspect_ratio?: string;

  @ApiPropertyOptional({ description: '计划集数', example: 12 })
  @IsOptional()
  episode_count?: number;

  @ApiPropertyOptional({ description: '单集目标时长（秒）', example: 60 })
  @IsOptional()
  target_seconds?: number;

  @ApiPropertyOptional({ description: '题材/一句话故事' })
  @IsOptional()
  @IsString()
  logline?: string;
}

/** 新建项目 */
export class CreateDramaProjectDto {
  @ApiProperty({ description: '剧名', example: '重生之我在末世开超市' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title: string;

  @ApiPropertyOptional({ description: '创作简报' })
  @IsOptional()
  @IsObject()
  brief?: DramaBriefDto;
}

/** 改项目元信息 */
export class UpdateDramaProjectDto {
  @ApiPropertyOptional({ description: '剧名' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title?: string;

  @ApiPropertyOptional({ description: '创作简报（合并进原有简报）' })
  @IsOptional()
  @IsObject()
  brief?: DramaBriefDto;
}

/** 删除项目：必须显式确认 */
export class DeleteDramaProjectDto {
  @ApiProperty({ description: '删除确认，必须为 true', example: true })
  @IsBoolean()
  confirm: boolean;
}

/** 新建分集 */
export class CreateEpisodeDto {
  @ApiProperty({ description: '分集号', example: 'EP003' })
  @IsString()
  @MinLength(2)
  @MaxLength(32)
  episode: string;

  @ApiPropertyOptional({ description: '本集标题' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
}

/** 写文档正文 */
export class WriteDocDto {
  @ApiProperty({ description: 'Markdown 正文' })
  @IsString()
  text: string;
}

/** AI 生成某阶段 */
export class RunStageDto {
  @ApiPropertyOptional({ description: '给模型的额外指令，例如"女主改成失忆"' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  instruction?: string;
}

/**
 * 跑流水线。
 *
 * mode 决定跑几步：
 *   step（默认）= 逐步确认，跑完一步停下等人看
 *   auto        = 一键跑本集，按依赖顺序一路推到卡住为止
 * 注意 auto 不会"跨集"——一键跑只跑当前这一集，这是刻意的：
 * 跨集连跑会把 60 集全交给模型，出问题没人能中途拦。
 */
export class RunPipelineDto {
  @ApiPropertyOptional({
    description: '运行模式：step 逐步确认（默认） / auto 一键跑本集',
    enum: ['step', 'auto'],
    example: 'step',
  })
  @IsOptional()
  @IsString()
  mode?: 'step' | 'auto';

  @ApiPropertyOptional({ description: '只跑指定阶段（点名覆写这一步）', example: 'write' })
  @IsOptional()
  @IsString()
  stage?: string;

  @ApiPropertyOptional({
    description: '强制依次重跑指定阶段（可覆盖已通过文档），如改画幅后刷新 视觉设定→导演定调→分镜→视频提示词',
    type: [String],
    example: ['assets', 'director', 'storyboard', 'video-prompts'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  stages?: string[];

  @ApiPropertyOptional({ description: '给模型的额外指令' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  instruction?: string;

  @ApiPropertyOptional({
    description: '是否连可选阶段（原著分析 / 对标拆解）一起跑，默认 false',
  })
  @IsOptional()
  @IsBoolean()
  include_optional?: boolean;

  @ApiPropertyOptional({
    description: '允许覆盖已有草稿（auto 模式下遇到有内容但没过门禁的阶段，默认会停下来问）',
  })
  @IsOptional()
  @IsBoolean()
  overwrite?: boolean;

  @ApiPropertyOptional({
    description: '整季连跑：按分集顺序对每一集跑 auto 全流程（卡住即停，再次调用从断点续跑）',
  })
  @IsOptional()
  @IsBoolean()
  all_episodes?: boolean;

  @ApiPropertyOptional({ description: '本次是否用云端强模型重跑（只重跑当前步，仍需过同一门禁；须已开启允许云端增强）' })
  @IsOptional()
  @IsBoolean()
  use_cloud?: boolean;

  @ApiPropertyOptional({ description: '质量升级触发原因标识（如 length_boosted / gate_fix_failed），仅作记账与展示' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  upgrade_reason?: string;

  @ApiPropertyOptional({ description: '勾选集数批量队列：按给定顺序逐集跑，单集失败自动跳过并汇总', type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  batch_episodes?: string[];
}
