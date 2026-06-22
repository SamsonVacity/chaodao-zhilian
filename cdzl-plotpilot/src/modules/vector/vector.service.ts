import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { VectorIndex } from './entities/vector-index.entity';
import { VectorDocument } from './entities/vector-document.entity';
import { VectorSearchLog } from './entities/vector-search-log.entity';
import { Novel } from '../novels/entities/novel.entity';
import { CreateVectorIndexDto, UpdateVectorIndexDto } from './dto/create-vector-index.dto';
import { CreateVectorDocumentDto, UpdateVectorDocumentDto, VectorSearchDto } from './dto/create-vector-document.dto';

@Injectable()
export class VectorService {
  constructor(
    @InjectRepository(VectorIndex) private indexRepo: Repository<VectorIndex>,
    @InjectRepository(VectorDocument) private docRepo: Repository<VectorDocument>,
    @InjectRepository(VectorSearchLog) private logRepo: Repository<VectorSearchLog>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string, userId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId, userId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // Vector Indices
  async findAllIndices(novelId: string, userId: string) { return this.indexRepo.find({ where: { novelId, userId }, order: { createdAt: 'DESC' } }); }
  async findOneIndex(id: string, userId: string) { const e = await this.indexRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createIndex(userId: string, dto: CreateVectorIndexDto) { await this.checkNovel(dto.novelId, userId); return this.indexRepo.save(this.indexRepo.create({ ...dto, userId })); }
  async updateIndex(id: string, userId: string, dto: UpdateVectorIndexDto) { const e = await this.findOneIndex(id, userId); Object.assign(e, dto); return this.indexRepo.save(e); }
  async removeIndex(id: string, userId: string) { return this.indexRepo.remove(await this.findOneIndex(id, userId)); }

  // Vector Documents
  async findAllDocs(indexId: string, userId: string) { return this.docRepo.find({ where: { indexId, userId }, order: { chunkIndex: 'ASC' } }); }
  async findOneDoc(id: string, userId: string) { const e = await this.docRepo.findOneBy({ id, userId }); if (!e) throw new NotFoundException(); return e; }
  async createDoc(userId: string, dto: CreateVectorDocumentDto) {
    const idx = await this.indexRepo.findOneBy({ id: dto.indexId, userId });
    if (!idx) throw new NotFoundException('Vector index not found');
    const tokenCount = Math.ceil(dto.content.length / 3);
    return this.docRepo.save(this.docRepo.create({ ...dto, userId, tokenCount, status: 'pending' }));
  }
  async updateDoc(id: string, userId: string, dto: UpdateVectorDocumentDto) { const e = await this.findOneDoc(id, userId); Object.assign(e, dto); return this.docRepo.save(e); }
  async removeDoc(id: string, userId: string) { return this.docRepo.remove(await this.findOneDoc(id, userId)); }

  private async fetchWithTimeout(url: string, options: RequestInit, timeoutMs = 30000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      if (!response.ok) throw new Error(`Engine responded ${response.status}`);
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async embedDocument(id: string, userId: string) {
    const doc = await this.findOneDoc(id, userId);
    try {
      const data = await this.fetchWithTimeout('http://127.0.0.1:18006/api/v1/engine/vector/embed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: doc.content, model: 'BAAI/bge-small-zh-v1.5', indexId: doc.indexId }),
      });
      doc.vectorId = data.vector_id || 'v_' + Date.now();
      doc.status = 'embedded';
      const index = await this.indexRepo.findOneBy({ id: doc.indexId });
      if (index) { index.documentCount += 1; await this.indexRepo.save(index); }
    } catch (err: any) {
      doc.status = 'failed';
    }
    return this.docRepo.save(doc);
  }

  async search(userId: string, dto: VectorSearchDto) {
    const startTime = Date.now();
    let status = 'completed';
    let resultIds = '';
    let maxScore = 0;
    let durationMs = 0;
    let results: any[] = [];
    try {
      const data = await this.fetchWithTimeout('http://127.0.0.1:18006/api/v1/engine/vector/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: dto.query, topK: dto.topK || 5, indexId: dto.indexId }),
      });
      results = data.results || [];
      resultIds = JSON.stringify(results.map((r: any) => r.id));
      maxScore = results.length > 0 ? Math.max(...results.map((r: any) => r.score || 0)) : 0;
      durationMs = Date.now() - startTime;
    } catch (err: any) {
      status = 'failed';
      durationMs = Date.now() - startTime;
    }
    await this.logRepo.save(this.logRepo.create({ userId, indexId: dto.indexId, query: dto.query, topK: dto.topK || 5, resultIds, maxScore, durationMs }));
    return { results, maxScore, durationMs, status };
  }

  // Search Logs
  async findLogsByIndex(indexId: string, userId: string) { return this.logRepo.find({ where: { indexId, userId }, order: { createdAt: 'DESC' } }); }
}
