export interface AiRequest {
  prompt: string;
  systemPrompt?: string;
  maxTokens?: number;
  temperature?: number;
}

export interface AiResponse {
  content: string;
  tokens: { prompt: number; completion: number; total: number };
  model: string;
  duration: number;
}

export interface AiAdapter {
  readonly modelName: string;
  generate(req: AiRequest): Promise<AiResponse>;
  generateStream?(req: AiRequest): AsyncIterable<string>;
}
