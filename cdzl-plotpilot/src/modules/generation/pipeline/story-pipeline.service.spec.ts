/**
 * StoryPipeline 十步管线接口实现验证
 *
 * 测试各步骤接口定义和顺序编排逻辑。
 */
import {
  PipelineStep,
  PipelineContext,
  GenerationResult,
  LLMGenerateRequest,
  LLMGenerateResponse,
} from './pipeline-step.interface';

describe('PipelineStep Interface', () => {
  it('should support step execution contract', async () => {
    const mockContext: PipelineContext = {
      novelId: 'novel-1',
      userId: 'user-1',
      chapterNumber: 3,
      accumulatedOutline: '',
      previousChapterSummary: '',
      activeForeshadows: [],
      characterStates: new Map(),
      tensionHistory: [],
      stepResults: new Map(),
      generatedContent: '',
      metadata: {},
    };

    const mockStep: PipelineStep = {
      name: 'mock_step',
      order: 1,
      execute: jest.fn().mockResolvedValue(mockContext),
    };

    const result = await mockStep.execute(mockContext);
    expect(result.novelId).toBe('novel-1');
    expect(mockStep.execute).toHaveBeenCalledWith(mockContext);
    expect(mockStep.name).toBe('mock_step');
    expect(mockStep.order).toBe(1);
  });

  it('should have correct PipelineContext structure', () => {
    const ctx: PipelineContext = {
      novelId: 'n1',
      userId: 'u1',
      chapterNumber: 5,
      accumulatedOutline: '大纲摘要',
      previousChapterSummary: '上一章：主角进入秘境',
      activeForeshadows: ['伏笔1', '伏笔2'],
      characterStates: new Map([['主角', '受伤状态']]),
      tensionHistory: [3.5, 5.2, 7.1],
      stepResults: new Map(),
      generatedContent: '',
      metadata: { totalWords: 4500 },
    };

    expect(ctx.activeForeshadows).toHaveLength(2);
    expect(ctx.characterStates.size).toBe(1);
    expect(ctx.tensionHistory).toHaveLength(3);
    expect(ctx.metadata.totalWords).toBe(4500);
    expect(ctx.accumulatedOutline).toBe('大纲摘要');
    expect(ctx.previousChapterSummary).toContain('秘境');
  });

  it('should support rollback in step interface', async () => {
    const rollbackSpy = jest.fn();
    const step: PipelineStep = {
      name: 'rollback_test',
      order: 5,
      execute: jest.fn(),
      rollback: rollbackSpy,
    };

    const ctx: PipelineContext = {
      novelId: 'n1',
      userId: 'u1',
      chapterNumber: 1,
      accumulatedOutline: '',
      previousChapterSummary: '',
      activeForeshadows: [],
      characterStates: new Map(),
      tensionHistory: [],
      stepResults: new Map(),
      generatedContent: '',
      metadata: {},
    };

    await step.rollback!(ctx);
    expect(rollbackSpy).toHaveBeenCalledWith(ctx);
  });
});

describe('GenerationResult structure', () => {
  it('should have correct shape', () => {
    const result: GenerationResult = {
      novelId: 'n1',
      chapterNumber: 10,
      chapterTitle: '第十章：决战',
      content: '章节正文...',
      metadata: {
        stepsCompleted: 10,
        tokenUsage: 8500,
        durationMs: 45000,
        tensionScore: 7.8,
        foreshadowsTouched: ['伏笔1'],
        charactersAppeared: ['主角', '反派'],
        consistencyScore: 0.92,
        styleScore: 0.88,
      },
    };

    expect(result.metadata.stepsCompleted).toBe(10);
    expect(result.metadata.tensionScore).toBeGreaterThan(0);
    expect(result.metadata.consistencyScore).toBeLessThanOrEqual(1);
  });
});

describe('LLM interfaces', () => {
  it('should define LLMGenerateRequest correctly', () => {
    const req: LLMGenerateRequest = {
      promptNodeKey: 'generate_chapter',
      inputParams: { genre: '玄幻' },
      temperature: 0.8,
      maxTokens: 4096,
    };

    expect(req.promptNodeKey).toBe('generate_chapter');
    expect(req.temperature).toBe(0.8);
  });

  it('should use raw prompts via systemPrompt/userPrompt', () => {
    const req: LLMGenerateRequest = {
      systemPrompt: '你是写作助手',
      userPrompt: '写一个开头',
      temperature: 0.5,
    };

    expect(req.systemPrompt).toBe('你是写作助手');
    expect(req.userPrompt).toBe('写一个开头');
  });

  it('should define LLMGenerateResponse structure', () => {
    const resp: LLMGenerateResponse = {
      text: '生成的内容...',
      usage: {
        total_tokens: 1200,
        prompt_tokens: 400,
        completion_tokens: 800,
      },
    };

    expect(resp.usage).toBeDefined();
    expect(resp.usage!.total_tokens).toBe(1200);
    expect(resp.usage!.prompt_tokens + resp.usage!.completion_tokens).toBe(1200);
  });
});

describe('Pipeline ordering', () => {
  it('should order steps by order field ascending', () => {
    const steps: PipelineStep[] = [
      { name: 'step_c', order: 3, execute: jest.fn() },
      { name: 'step_a', order: 1, execute: jest.fn() },
      { name: 'step_b', order: 2, execute: jest.fn() },
    ];

    steps.sort((a, b) => a.order - b.order);
    expect(steps.map((s) => s.name)).toEqual(['step_a', 'step_b', 'step_c']);
  });

  it('should execute steps in order', async () => {
    const executionOrder: string[] = [];

    const steps: PipelineStep[] = [
      { name: 'load_context', order: 1, execute: async () => { executionOrder.push('load_context'); return {} as any; } },
      { name: 'generate_outline', order: 2, execute: async () => { executionOrder.push('generate_outline'); return {} as any; } },
      { name: 'write_content', order: 3, execute: async () => { executionOrder.push('write_content'); return {} as any; } },
      { name: 'review', order: 4, execute: async () => { executionOrder.push('review'); return {} as any; } },
    ];

    steps.sort((a, b) => a.order - b.order);
    for (const step of steps) {
      await step.execute({} as any);
    }

    expect(executionOrder).toEqual(['load_context', 'generate_outline', 'write_content', 'review']);
  });
});
