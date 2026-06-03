import { Injectable, Logger } from '@nestjs/common';
import { Project } from '../../projects/entities/project.entity';

@Injectable()
export class CharacterStage {
  private readonly logger = new Logger(CharacterStage.name);

  async execute(_project: Project, _model: string): Promise<void> {
    this.logger.log('人物阶段：使用已有人物设定');
  }
}
