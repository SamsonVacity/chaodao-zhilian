/**
 * 十步生成管线 - 步骤接口与上下文定义
 */

export interface PipelineStep {
  /** 步骤名称 */
  name: string;
  /** 执行顺序（1-10） */
  order: number;
  /** 执行核心逻辑 */
  execute(context: PipelineContext): Promise<PipelineContext>;
  /** 失败回滚 */
  rollback?(context: PipelineContext): Promise<void>;
}

export interface PipelineContext {
  novelId: string;
  userId: string;
  chapterNumber: number;
  chapterTitle?: string;

  // 累积上下文
  accumulatedOutline: string;
  previousChapterSummary: string;
  activeForeshadows: string[];
  characterStates: Map<string, string>;
  tensionHistory: number[];

  // 步骤输出
  stepResults: Map<string, any>;

  // 错误
  error?: string;

  // 最终输出
  generatedContent: string;
  metadata: Record<string, any>;
}

export interface GenerationResult {
  novelId: string;
  chapterNumber: number;
  chapterTitle: string;
  content: string;
  metadata: {
    stepsCompleted: number;
    tokenUsage: number;
    durationMs: number;
    tensionScore: number;
    foreshadowsTouched: string[];
    charactersAppeared: string[];
    consistencyScore: number;
    styleScore: number;
  };
}

export interface LLMGenerateRequest {
  promptNodeKey?: string;
  inputParams?: Record<string, any>;
  systemPrompt?: string;
  userPrompt?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface LLMGenerateResponse {
  text: string;
  usage?: {
    total_tokens: number;
    prompt_tokens: number;
    completion_tokens: number;
  };
}
