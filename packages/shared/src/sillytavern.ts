import type { BibleEntryInput, SelectiveLogic } from './schemas.ts';
import type { BibleEntryDTO } from './dto.ts';

/**
 * SillyTavern 世界书 / 角色卡的导入与导出（PRD FR-10，data-model "SillyTavern 字段映射"）。
 * 纯函数，前端用于导入预览，后端用于测试与导出。
 */

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const strList = (v: unknown): string[] =>
  Array.isArray(v)
    ? v
        .map(str)
        .map((s) => s.trim())
        .filter(Boolean)
    : typeof v === 'string'
      ? v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

/** ST selectiveLogic 数值：0 AND_ANY，1 NOT_ALL，2 NOT_ANY，3 AND_ALL */
const ST_LOGIC: SelectiveLogic[] = ['and_any', 'not_all', 'not_any', 'and_all'];
const logicFromSt = (v: unknown): SelectiveLogic => ST_LOGIC[Number(v)] ?? 'and_any';
const logicToSt = (l: SelectiveLogic): number => Math.max(0, ST_LOGIC.indexOf(l));

// ---------------- 世界书 ----------------

/** 我们映射成独立字段的 ST 键；其余原样存入 source_meta */
const WB_MAPPED = new Set([
  'key',
  'keys',
  'keysecondary',
  'secondary_keys',
  'comment',
  'name',
  'content',
  'constant',
  'order',
  'insertion_order',
  'disable',
  'enabled',
  'selectiveLogic',
]);

function worldbookEntry(
  raw: Obj,
  source: BibleEntryInput['source'],
  bookName: string,
): BibleEntryInput | null {
  const keys = strList(raw.key ?? raw.keys);
  const content = str(raw.content);
  const ext = isObj(raw.extensions) ? raw.extensions : {};
  const name =
    str(raw.comment).trim() || str(raw.name).trim() || keys[0] || content.slice(0, 12).trim();
  if (!name && !content) return null;
  const meta: Obj = {};
  for (const [k, v] of Object.entries(raw)) if (!WB_MAPPED.has(k)) meta[k] = v;
  if (bookName) meta._book = bookName;
  const disabled = raw.disable === true || raw.enabled === false;
  return {
    type: 'lore',
    name: name || '未命名条目',
    keys,
    secondary_keys: strList(raw.keysecondary ?? raw.secondary_keys),
    selective_logic: logicFromSt(raw.selectiveLogic ?? ext.selectiveLogic),
    content,
    constant: raw.constant === true,
    priority: Number.isFinite(Number(raw.order ?? raw.insertion_order))
      ? Math.round(Number(raw.order ?? raw.insertion_order))
      : 100,
    enabled: !disabled,
    source,
    source_meta: meta,
    notes: '',
  };
}

/**
 * 解析世界书 JSON。支持：
 * - ST 原生导出 `{ entries: { "0": {...}, ... } }`
 * - 角色卡内嵌 / V2 规范 `{ name, entries: [...] }`
 */
export function parseWorldbook(
  json: unknown,
  source: BibleEntryInput['source'] = 'st_worldbook',
): { name: string; entries: BibleEntryInput[] } {
  if (!isObj(json)) throw new Error('不是有效的世界书 JSON');
  const name = str(json.name);
  const rawEntries = json.entries;
  let list: unknown[];
  if (Array.isArray(rawEntries)) list = rawEntries;
  else if (isObj(rawEntries)) {
    list = Object.values(rawEntries).sort((a, b) => {
      const da = isObj(a) ? Number(a.displayIndex ?? a.uid ?? 0) : 0;
      const db = isObj(b) ? Number(b.displayIndex ?? b.uid ?? 0) : 0;
      return da - db;
    });
  } else throw new Error('世界书中没有 entries 字段');
  const entries = list
    .filter(isObj)
    .map((e) => worldbookEntry(e, source, name))
    .filter((e): e is BibleEntryInput => e !== null);
  return { name, entries };
}

/** 导出为 ST 世界书格式（ST 可直接导入） */
export function toStWorldbook(entries: BibleEntryDTO[]): { entries: Record<string, Obj> } {
  const out: Record<string, Obj> = {};
  entries.forEach((e, uid) => {
    const meta = { ...e.source_meta };
    delete meta._book;
    delete meta.uid;
    delete meta.displayIndex;
    out[String(uid)] = {
      ...ST_ENTRY_DEFAULTS,
      // 导入时保留的原字段
      ...meta,
      // 我们的可编辑字段优先
      uid,
      displayIndex: uid,
      key: e.keys.length ? e.keys : [e.name],
      keysecondary: e.secondary_keys,
      selectiveLogic: logicToSt(e.selective_logic),
      comment: e.name,
      content: e.content,
      constant: e.constant,
      order: e.priority,
      disable: !e.enabled,
    };
  });
  return { entries: out };
}

/** ST 新建条目的默认字段（缺失时 ST 也能读取，但补全后在 ST 界面里显示更完整） */
const ST_ENTRY_DEFAULTS: Obj = {
  vectorized: false,
  selective: true,
  selectiveLogic: 0,
  addMemo: true,
  order: 100,
  position: 0,
  disable: false,
  excludeRecursion: false,
  preventRecursion: false,
  delayUntilRecursion: false,
  probability: 100,
  useProbability: true,
  depth: 4,
  group: '',
  groupOverride: false,
  groupWeight: 100,
  scanDepth: null,
  caseSensitive: null,
  matchWholeWords: null,
  useGroupScoring: null,
  automationId: '',
  role: null,
  sticky: 0,
  cooldown: 0,
  delay: 0,
};

// ---------------- 角色卡 ----------------

export interface ParsedCard {
  name: string;
  /** 人物条目（type=character） */
  character: BibleEntryInput;
  /** 内嵌世界书（character_book）导入为设定条目 */
  lore: BibleEntryInput[];
}

/** 解析角色卡 JSON：V1（扁平）/ V2 `chara_card_v2` / V3 `chara_card_v3` */
export function parseCharacterCard(json: unknown): ParsedCard {
  if (!isObj(json)) throw new Error('不是有效的角色卡 JSON');
  const data: Obj = isObj(json.data) ? json.data : json;
  const name = str(data.name).trim() || str(json.name).trim();
  if (!name) throw new Error('角色卡缺少 name');
  const sub = (s: string) => s.replace(/\{\{char\}\}|<BOT>/gi, name).trim();

  const parts: string[] = [];
  const description = sub(str(data.description));
  const personality = sub(str(data.personality));
  const scenario = sub(str(data.scenario));
  if (description) parts.push(description);
  if (personality) parts.push(`【性格】${personality}`);
  if (scenario) parts.push(`【场景】${scenario}`);

  const meta: Obj = { spec: str(json.spec) || 'v1' };
  for (const k of [
    'first_mes',
    'mes_example',
    'creator_notes',
    'system_prompt',
    'post_history_instructions',
    'alternate_greetings',
    'tags',
    'creator',
    'character_version',
  ]) {
    if (data[k] !== undefined && data[k] !== '') meta[k] = data[k];
  }
  meta.description = str(data.description);
  meta.personality = str(data.personality);
  meta.scenario = str(data.scenario);

  const character: BibleEntryInput = {
    type: 'character',
    name,
    keys: [name],
    content: parts.join('\n\n'),
    source: 'st_card',
    source_meta: meta,
  };

  let lore: BibleEntryInput[] = [];
  if (isObj(data.character_book)) {
    try {
      lore = parseWorldbook(data.character_book, 'st_card').entries;
    } catch {
      lore = [];
    }
  }
  return { name, character, lore };
}

// ---------------- PNG ----------------

/** 读取 PNG 中所有 tEXt 块（ST 角色卡把 base64 JSON 存在 chara / ccv3） */
export function readPngText(bytes: Uint8Array): Record<string, string> {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 8 || sig.some((b, i) => bytes[i] !== b)) throw new Error('不是 PNG 文件');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const latin1 = new TextDecoder('latin1');
  const out: Record<string, string> = {};
  let pos = 8;
  while (pos + 8 <= bytes.length) {
    const len = view.getUint32(pos);
    const type = latin1.decode(bytes.subarray(pos + 4, pos + 8));
    const data = bytes.subarray(pos + 8, pos + 8 + len);
    if (type === 'tEXt') {
      const zero = data.indexOf(0);
      if (zero > 0)
        out[latin1.decode(data.subarray(0, zero))] = latin1.decode(data.subarray(zero + 1));
    }
    if (type === 'IEND') break;
    pos += 12 + len;
  }
  return out;
}

function base64ToUtf8(b64: string): string {
  const bin = atob(b64.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * 写入 PNG tEXt 块（替换同名块），插在 IEND 之前。
 * 值必须是 latin1 文本：ST 角色卡用 base64，天然满足。
 */
export function writePngText(png: Uint8Array, entries: Record<string, string>): Uint8Array {
  readPngText(png); // 校验签名
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const latin1 = new TextDecoder('latin1');
  const keep: Uint8Array[] = [png.subarray(0, 8)];
  let pos = 8;
  let iend: Uint8Array | null = null;
  while (pos + 8 <= png.length) {
    const len = view.getUint32(pos);
    const type = latin1.decode(png.subarray(pos + 4, pos + 8));
    const chunk = png.subarray(pos, pos + 12 + len);
    if (type === 'IEND') {
      iend = chunk;
      break;
    }
    if (type === 'tEXt') {
      const data = png.subarray(pos + 8, pos + 8 + len);
      const key = latin1.decode(data.subarray(0, Math.max(0, data.indexOf(0))));
      if (!(key in entries)) keep.push(chunk);
    } else keep.push(chunk);
    pos += 12 + len;
  }
  if (!iend) throw new Error('PNG 缺少 IEND');
  for (const [key, value] of Object.entries(entries)) {
    const body = new Uint8Array(4 + key.length + 1 + value.length);
    body.set([0x74, 0x45, 0x58, 0x74], 0); // "tEXt"
    for (let i = 0; i < key.length; i++) body[4 + i] = key.charCodeAt(i);
    body[4 + key.length] = 0;
    for (let i = 0; i < value.length; i++) body[5 + key.length + i] = value.charCodeAt(i) & 0xff;
    const chunk = new Uint8Array(12 + body.length - 4);
    const cv = new DataView(chunk.buffer);
    cv.setUint32(0, body.length - 4);
    chunk.set(body, 4);
    cv.setUint32(chunk.length - 4, crc32(body));
    keep.push(chunk);
  }
  keep.push(iend);
  const out = new Uint8Array(keep.reduce((s, c) => s + c.length, 0));
  let o = 0;
  for (const c of keep) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/** ST 角色卡 V2：分段合并进 description / personality / scenario；原卡的其他字段原样带回 */
export function toStCharacterCard(
  entry: { name: string; source_meta: Record<string, unknown> },
  sections: { key: string; label: string; content: string }[],
): object {
  const meta = entry.source_meta ?? {};
  const pick = (k: string) => sections.find((s) => s.key === k)?.content.trim() ?? '';
  const used = new Set(['personality', 'background']);
  const description = sections
    .filter((s) => !used.has(s.key) && s.content.trim())
    .map((s) => `【${s.label}】${s.content.trim()}`)
    .join('\n\n');
  const keepMeta = (k: string) => (meta[k] !== undefined ? { [k]: meta[k] } : {});
  return {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: entry.name,
      description,
      personality: pick('personality'),
      scenario: pick('background'),
      first_mes: typeof meta.first_mes === 'string' ? meta.first_mes : '',
      mes_example: typeof meta.mes_example === 'string' ? meta.mes_example : '',
      creator_notes: typeof meta.creator_notes === 'string' ? meta.creator_notes : '',
      system_prompt: typeof meta.system_prompt === 'string' ? meta.system_prompt : '',
      post_history_instructions:
        typeof meta.post_history_instructions === 'string' ? meta.post_history_instructions : '',
      alternate_greetings: Array.isArray(meta.alternate_greetings) ? meta.alternate_greetings : [],
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      ...keepMeta('creator'),
      ...keepMeta('character_version'),
      extensions: {},
    },
  };
}

/** 把角色卡 JSON 写进 PNG（chara = base64 UTF-8 JSON） */
export function embedCharacterCard(png: Uint8Array, card: object): Uint8Array {
  return writePngText(png, { chara: utf8ToBase64(JSON.stringify(card)) });
}

// ---------------- 统一入口 ----------------

export interface StImportPreview {
  kind: 'worldbook' | 'card';
  /** 世界书名或角色名 */
  name: string;
  entries: BibleEntryInput[];
}

/** 根据文件内容自动识别世界书 / 角色卡（JSON 或 PNG） */
export function parseStFile(fileName: string, bytes: Uint8Array): StImportPreview {
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  let json: unknown;
  if (isPng) {
    const text = readPngText(bytes);
    const payload = text.ccv3 ?? text.chara;
    if (!payload) throw new Error('PNG 中没有找到角色卡数据（chara / ccv3）');
    json = JSON.parse(base64ToUtf8(payload));
  } else {
    // TextDecoder 默认会去掉 UTF-8 BOM
    const raw = new TextDecoder('utf-8').decode(bytes);
    try {
      json = JSON.parse(raw);
    } catch {
      throw new Error(`${fileName} 不是有效的 JSON`);
    }
  }
  if (!isObj(json)) throw new Error('无法识别的文件内容');
  const looksLikeCard =
    isPng ||
    typeof json.spec === 'string' ||
    (isObj(json.data) && 'name' in json.data) ||
    ('first_mes' in json && 'name' in json);
  if (looksLikeCard) {
    const card = parseCharacterCard(json);
    return { kind: 'card', name: card.name, entries: [card.character, ...card.lore] };
  }
  const wb = parseWorldbook(json);
  return {
    kind: 'worldbook',
    name: wb.name || fileName.replace(/\.json$/i, ''),
    entries: wb.entries,
  };
}
