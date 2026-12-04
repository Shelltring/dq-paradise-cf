import { describe, expect, it } from 'vitest';
import { getAlmanac } from '../../../apps/web/src/components/dashboard/DailyAlmanac';

describe('DailyAlmanac', () => {
  it('derives the lunar date and every recommended and avoided item', () => {
    const almanac = getAlmanac('2026-12-03');
    expect(almanac).toMatchObject({
      lunar: '农历十月廿五',
      year: '丙午(马)年',
      weekday: '星期四',
    });
    expect(almanac.yi).toHaveLength(4);
    expect(almanac.ji).toHaveLength(4);
    expect(almanac.yi[0]).toEqual({
      activity: '力量训练',
      category: '健康',
      description: '动作控制比重量更有收获',
    });
    expect(almanac.ji[0]).toEqual({
      activity: '深度工作',
      category: '工作',
      description: '频繁通知会切碎思路',
    });
  });
});
