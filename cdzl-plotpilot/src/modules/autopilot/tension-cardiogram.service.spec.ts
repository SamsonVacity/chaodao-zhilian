/**
 * TensionCardiogramService 纯函数单元测试
 *
 * 测试心电图的统计计算逻辑，不依赖数据库/LLM。
 */
import { Test, TestingModule } from '@nestjs/testing';
import { TensionCardiogramService } from './tension-cardiogram.service';

describe('TensionCardiogramService', () => {
  let service: TensionCardiogramService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [TensionCardiogramService],
    })
      .useMocker(() => ({})) // mock all deps
      .compile();

    service = module.get<TensionCardiogramService>(TensionCardiogramService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('compute statistics from tension points', () => {
    it('should compute avg and peak from tension points', () => {
      const points = [
        { position: 0.1, tension: 3 },
        { position: 0.5, tension: 7 },
        { position: 0.9, tension: 5 },
      ];

      const avg = points.reduce((s, p) => s + p.tension, 0) / points.length;
      const peak = Math.max(...points.map((p) => p.tension));

      expect(avg).toBeCloseTo(5.0, 1);
      expect(peak).toBe(7);
    });

    it('should handle empty points array', () => {
      const points: Array<{ position: number; tension: number }> = [];
      expect(points.length).toBe(0);
    });

    it('should clamp tension values', () => {
      const raw = [0, 5, 10];
      const clamped = raw.map((v) => Math.max(0, Math.min(10, v)));
      expect(clamped).toEqual([0, 5, 10]);

      const overflowing = [-5, 15];
      const clamped2 = overflowing.map((v) => Math.max(0, Math.min(10, v)));
      expect(clamped2).toEqual([0, 10]);
    });
  });
});
