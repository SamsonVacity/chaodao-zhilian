import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { VariableRegistry } from '../entities/variable-registry.entity';

@Injectable()
export class VariablesService {
  constructor(
    @InjectRepository(VariableRegistry)
    private readonly variableRepository: Repository<VariableRegistry>,
  ) {}

  async findAll(): Promise<VariableRegistry[]> {
    return this.variableRepository.find({
      order: { name: 'ASC' },
    });
  }

  async findOne(name: string): Promise<VariableRegistry> {
    const variable = await this.variableRepository.findOne({ where: { name } });
    if (!variable) {
      throw new NotFoundException(`Variable "${name}" not found`);
    }
    return variable;
  }

  async createOrUpdate(
    name: string,
    data: Partial<VariableRegistry>,
  ): Promise<VariableRegistry> {
    let variable = await this.variableRepository.findOne({ where: { name } });
    if (variable) {
      Object.assign(variable, data);
    } else {
      variable = this.variableRepository.create({ name, ...data });
    }
    return this.variableRepository.save(variable);
  }

  async remove(name: string): Promise<void> {
    const result = await this.variableRepository.delete({ name });
    if (result.affected === 0) {
      throw new NotFoundException(`Variable "${name}" not found`);
    }
  }
}
