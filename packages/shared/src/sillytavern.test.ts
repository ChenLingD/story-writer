import { describe, expect, it } from 'vitest';
import { matchEntry } from './bible-match.ts';
import type { BibleEntryDTO } from './dto.ts';
import {
  embedCharacterCard,
  parseStFile,
  parseWorldbook,
  readPngText,
  toStCharacterCard,
  toStWorldbook,
} from './sillytavern.ts';

const enc = (s: string) => new TextEncoder().encode(s);
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

/** 构造一个只含 tEXt 块的最小 PNG（CRC 不校验） */
function pngWithText(keyword: string, text: string): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    new DataView(out.buffer).setUint32(0, data.length);
    out.set(enc(type), 4);
    out.set(data, 8);
    return out;
  };
  const payload = new Uint8Array([...enc(keyword), 0, ...enc(text)]);
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', new Uint8Array(13)),
    chunk('tEXt', payload),
    chunk('IEND', new Uint8Array()),
  ];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const res = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    res.set(p, o);
    o += p.length;
  }
  return res;
}

const stWorldbook = {
  entries: {
    '1': {
      uid: 1,
      key: ['精灵', 'elf'],
      keysecondary: ['森林'],
      comment: '精灵族',
      content: '精灵寿命漫长。',
      constant: false,
      selectiveLogic: 3,
      order: 50,
      position: 1,
      depth: 4,
      disable: false,
      displayIndex: 1,
    },
    '0': {
      uid: 0,
      key: ['魔法'],
      keysecondary: [],
      comment: '',
      content: '魔法需要代价。',
      constant: true,
      order: 100,
      position: 0,
      disable: true,
      displayIndex: 0,
    },
  },
};

describe('SillyTavern 世界书', () => {
  it('映射字段并保留其余字段', () => {
    const { entries } = parseWorldbook(stWorldbook);
    expect(entries.map((e) => e.name)).toEqual(['魔法', '精灵族']);
    const elf = entries[1]!;
    expect(elf.keys).toEqual(['精灵', 'elf']);
    expect(elf.secondary_keys).toEqual(['森林']);
    expect(elf.selective_logic).toBe('and_all');
    expect(elf.priority).toBe(50);
    expect(elf.source_meta).toMatchObject({ position: 1, depth: 4 });
    expect(entries[0]!.enabled).toBe(false);
    expect(entries[0]!.constant).toBe(true);
  });

  it('导出后可被重新导入且字段一致', () => {
    const imported = parseWorldbook(stWorldbook).entries;
    const dtos = imported.map((e, i) => ({
      id: String(i),
      project_id: 'p',
      created_at: '',
      updated_at: '',
      type: 'lore',
      keys: [],
      secondary_keys: [],
      selective_logic: 'and_any',
      content: '',
      constant: false,
      priority: 100,
      enabled: true,
      source: 'st_worldbook',
      source_meta: {},
      notes: '',
      ...e,
    })) as BibleEntryDTO[];
    dtos[1]!.content = '精灵寿命漫长，厌恶钢铁。';
    const out = toStWorldbook(dtos);
    expect(out.entries['1']).toMatchObject({
      comment: '精灵族',
      position: 1,
      selectiveLogic: 3,
      order: 50,
      content: '精灵寿命漫长，厌恶钢铁。',
      uid: 1,
    });
    expect(out.entries['0']).toMatchObject({ disable: true, constant: true, key: ['魔法'] });
    const again = parseWorldbook(JSON.parse(JSON.stringify(out))).entries;
    expect(again[1]!.content).toBe('精灵寿命漫长，厌恶钢铁。');
    expect(again[1]!.selective_logic).toBe('and_all');
  });
});

describe('SillyTavern 角色卡', () => {
  const card = {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: '艾琳',
      description: '{{char}}是一名半精灵游侠。',
      personality: '冷静、寡言',
      scenario: '边境森林',
      first_mes: '你好。',
      mes_example: '',
      tags: ['奇幻'],
      character_book: {
        name: '艾琳的世界',
        entries: [
          {
            keys: ['银月城'],
            content: '北方的城市。',
            enabled: true,
            insertion_order: 10,
            comment: '银月城',
          },
        ],
      },
    },
  };

  it('JSON 角色卡：人物 + 内嵌世界书', () => {
    const p = parseStFile('card.json', enc(JSON.stringify(card)));
    expect(p.kind).toBe('card');
    expect(p.name).toBe('艾琳');
    expect(p.entries[0]).toMatchObject({
      type: 'character',
      name: '艾琳',
      keys: ['艾琳'],
      source: 'st_card',
    });
    expect(p.entries[0]!.content).toContain('艾琳是一名半精灵游侠');
    expect(p.entries[0]!.content).toContain('【性格】冷静、寡言');
    expect(p.entries[1]).toMatchObject({ name: '银月城', keys: ['银月城'], priority: 10 });
  });

  it('PNG 角色卡（chara tEXt，UTF-8 中文）', () => {
    const png = pngWithText('chara', b64(JSON.stringify(card)));
    expect(Object.keys(readPngText(png))).toEqual(['chara']);
    const p = parseStFile('card.png', png);
    expect(p.name).toBe('艾琳');
    expect(p.entries).toHaveLength(2);
  });

  it('分段导出为角色卡 PNG，替换旧的 chara 块，可以再导入', () => {
    const old = pngWithText('chara', b64('{"old":true}'));
    const cardJson = toStCharacterCard(
      { name: '林夏', source_meta: { first_mes: '你好。', tags: ['悬疑'] } },
      [
        { key: 'appearance', label: '外貌', content: '琥珀色眼睛' },
        { key: 'personality', label: '性格', content: '冷静' },
        { key: 'background', label: '背景', content: '回到旧宅' },
        { key: 'speech', label: '说话方式', content: '' },
      ],
    );
    const png = embedCharacterCard(old, cardJson);
    expect(Object.keys(readPngText(png))).toEqual(['chara']);
    const back = parseStFile('linxia.png', png);
    expect(back.name).toBe('林夏');
    const meta = back.entries[0]!.source_meta as Record<string, unknown>;
    expect(meta.description).toBe('【外貌】琥珀色眼睛');
    expect(meta.personality).toBe('冷静');
    expect(meta.scenario).toBe('回到旧宅');
    expect(meta.first_mes).toBe('你好。');
  });

  it('世界书 JSON 不会被误认成角色卡', () => {
    expect(parseStFile('wb.json', enc(JSON.stringify(stWorldbook))).kind).toBe('worldbook');
  });
});

describe('关键词匹配', () => {
  const base = {
    keys: ['林夏', '/夏夏?/'],
    secondary_keys: [],
    selective_logic: 'and_any' as const,
    constant: false,
    enabled: true,
  };
  it('子串、正则、常驻、禁用', () => {
    expect(matchEntry(base, '林夏推开门')).toEqual({ by: 'keyword', key: '林夏' });
    expect(matchEntry(base, '夏夏笑了')).toEqual({ by: 'keyword', key: '/夏夏?/' });
    expect(matchEntry(base, '无关文本')).toBeNull();
    expect(matchEntry({ ...base, constant: true }, '')).toEqual({ by: 'constant' });
    expect(matchEntry({ ...base, enabled: false, constant: true }, '林夏')).toBeNull();
  });
  it('次关键词逻辑', () => {
    const e = { ...base, keys: ['精灵'], secondary_keys: ['森林', '弓'] };
    expect(matchEntry({ ...e, selective_logic: 'and_any' }, '精灵在森林')).not.toBeNull();
    expect(matchEntry({ ...e, selective_logic: 'and_all' }, '精灵在森林')).toBeNull();
    expect(matchEntry({ ...e, selective_logic: 'and_all' }, '精灵在森林拉弓')).not.toBeNull();
    expect(matchEntry({ ...e, selective_logic: 'not_any' }, '精灵在森林')).toBeNull();
    expect(matchEntry({ ...e, selective_logic: 'not_any' }, '精灵在城里')).not.toBeNull();
    expect(matchEntry({ ...e, selective_logic: 'not_all' }, '精灵在森林')).not.toBeNull();
    expect(matchEntry({ ...e, selective_logic: 'not_all' }, '精灵在森林拉弓')).toBeNull();
  });
});
