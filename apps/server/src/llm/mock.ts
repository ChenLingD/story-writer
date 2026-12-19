import { countWords } from '@sw/shared';
import type { ChatMessage, LLMProvider, StreamOptions, StreamResult } from './types.ts';

/**
 * 测试用模型：base_url 为 `mock://` 的 Provider 使用它。
 * 根据系统提示里的任务标记返回固定格式的输出，便于离线开发与 E2E。
 */
export class MockProvider implements LLMProvider {
  constructor(private delayMs = 5) {}

  async *stream(
    messages: ChatMessage[],
    opts: StreamOptions,
  ): AsyncGenerator<string, StreamResult> {
    const system = messages
      .filter((m) => m.role === 'system')
      .map((m) => (typeof m.content === 'string' ? m.content : ''))
      .join('\n');
    const last = messages.at(-1);
    const userText = typeof last?.content === 'string' ? last.content : '';
    // 模拟推理模型把输出额度全用在思考上：一个字都没写出来
    if (system.includes('[任务:修改影响') && system.includes('模拟额度用完'))
      return { finish_reason: 'length' };
    // 模拟思考很久 / 中途断线 / 什么都没返回，用来测试等待和失败时的显示
    const chatting = !userText.startsWith('[任务:记录]');
    if (chatting && userText.includes('模拟思考'))
      for (let i = 0; i < 12; i++) {
        opts.onThinking?.('先想想这一段该怎么写，再动笔。'.repeat(4));
        await new Promise((r) => setTimeout(r, 200));
        if (opts.signal?.aborted) return {};
      }
    if (chatting && userText.includes('模拟断线')) throw new TypeError('terminated');
    if (chatting && userText.includes('模拟空回复')) return { finish_reason: 'stop' };
    const output = mockReply(system, userText);
    // 按小块输出，模拟流式
    for (let i = 0; i < output.length; i += 8) {
      if (opts.signal?.aborted) break;
      if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
      yield output.slice(i, i + 8);
    }
    return { finish_reason: 'stop', usage: { prompt_tokens: 0, completion_tokens: output.length } };
  }

  async listModels() {
    return ['mock-writer', 'mock-vision'];
  }
}

/** 系统提示里"- key（标签）"形式的分段键 */
function listedKeys(system: string): string[] {
  return [...system.matchAll(/^- ([\w一-鿿-]+)（/gm)].map((m) => m[1]!);
}

function sectionsBlock(value: Record<string, string>): string {
  return ['```sw:sections', JSON.stringify(value, null, 2), '```'].join('\n');
}

function mockPortrait(system: string): string | null {
  if (system.includes('[任务:画像描述]')) {
    const text: Record<string, string> = {
      appearance: '鹅蛋脸，眉眼细长，琥珀色的眼睛在光下偏浅；黑发及肩，发尾微卷。',
      body: '身形清瘦，站姿笔直，习惯把手插在旧风衣口袋里。',
    };
    return sectionsBlock(
      Object.fromEntries(listedKeys(system).map((k) => [k, text[k] ?? `（${k} 的描述）`])),
    );
  }
  if (system.includes('[任务:画像润色]')) {
    // 系统提示里每段为"- key（标签）：\n内容"
    const out: Record<string, string> = {};
    for (const m of system.matchAll(
      /^- ([\w一-鿿-]+)（[^）]*）：\n([\s\S]*?)(?=\n- |\n\n(?:## 输出格式|只输出))/gm,
    ))
      out[m[1]!] = `${m[2]!.trim().replace(/[。.]$/, '')}，说话时总是先停顿半拍。`;
    return [
      '```sw:sections',
      JSON.stringify(
        Object.fromEntries(
          Object.entries(out).map(([k, v]) => [
            k,
            { content: v, note: '我理解她表面随和、其实很有分寸。' },
          ]),
        ),
        null,
        2,
      ),
      '```',
    ].join('\n');
  }
  if (system.includes('[任务:分段模板]')) {
    return [
      '```sw:sections',
      JSON.stringify([
        {
          key: 'race',
          label: '种族',
          hint: '人物属于哪个种族、血统纯度',
          reason: '世界书里有多个种族',
        },
      ]),
      '```',
    ].join('\n');
  }
  if (system.includes('[任务:画像拆分]')) {
    const content =
      system
        .split('原文：\n')[1]
        ?.split(/\n\n(?:## 输出格式|只输出)/)[0]
        ?.trim() ?? '';
    return sectionsBlock({ personality: content, _rest: '' });
  }
  return null;
}

function mockStoryMap(system: string): string | null {
  const block = (v: object) => ['```sw:storymap', JSON.stringify(v, null, 2), '```'].join('\n');
  if (system.includes('[任务:故事图提取]')) {
    const text = system.split(/章正文：\n/)[1] ?? '';
    const quote = text.replace(/\s+/g, '').slice(0, 10);
    const who = /^人物：([^、\n（]+)/m.exec(system)?.[1];
    const has = /^N1 /m.test(system);
    return block({
      nodes: [
        {
          ref: 'new1',
          kind: 'event',
          title: '雨夜回到旧宅',
          description: '林夏冒雨回到十年没回的旧宅。',
          quote,
          story_time: '回乡第一晚',
          story_order: 10,
          characters: who ? [who] : [],
          importance: 3,
          plotline: '主线',
        },
        {
          ref: 'new2',
          kind: 'foreshadow',
          title: '阁楼的响动',
          description: '阁楼传来响动，来源不明。',
          quote: '',
          story_order: 11,
          importance: 2,
          plotline: '主线',
        },
      ],
      edges: [
        { from: 'new1', to: 'new2', kind: 'sequence', label: '' },
        ...(has ? [{ from: 'N1', to: 'new1', kind: 'cause', label: '' }] : []),
      ],
    });
  }
  if (system.includes('[任务:故事图修订]')) {
    const ref = /作者的批注：\n(N\d+)/.exec(system)?.[1] ?? 'N1';
    return block({
      updates: [
        {
          id: ref,
          description: '按批注改过的描述。',
          story_time: '十年前',
          note: '我理解作者想把它挪到十年前。',
        },
      ],
    });
  }
  return null;
}

function mockCharacters(system: string): string | null {
  const block = (v: object) => ['```sw:characters', JSON.stringify(v, null, 2), '```'].join('\n');
  // 只取"人物"列表里的名字（提示词里其他行也以"- "开头）
  const list = (system.split(/\n人物[^\n]*：\n/)[1] ?? '').split(/\n(?!- )/)[0] ?? '';
  const names = [...list.matchAll(/^- ([^（：\n]+)/gm)].map((m) => m[1]!.trim());
  if (system.includes('[任务:人物跟踪]')) {
    const [a, b] = names;
    const text = system.split(/章正文：\n/)[1] ?? '';
    const dead = a && new RegExp(`^- ${a}.*=死亡`, 'm').test(system);
    return block({
      present: names.filter((n) => text.includes(n)),
      events: a
        ? [
            {
              character: a,
              content: `${a}回到旧宅，发现有人来过。`,
              importance: 3,
              quote: text.replace(/\s+/g, '').slice(0, 10),
            },
          ]
        : [],
      states: a
        ? [
            { character: a, field: 'location', value: '旧宅阁楼' },
            { character: a, field: 'health', value: dead ? '死亡' : '轻伤' },
          ]
        : [],
      relations:
        a && b
          ? [
              {
                from: a,
                to: b,
                type: 'family',
                label: '兄妹',
                directed: false,
                change: 'new',
                replaces: null,
                note: '本章交代',
              },
            ]
          : [],
      new_characters:
        text.includes('周婶') && !names.includes('周婶')
          ? [{ name: '周婶', description: '隔壁邻居，告诉林夏哥哥的消息', aliases: ['周阿姨'] }]
          : [],
      conflicts: dead
        ? [{ character: a, issue: `${a}在前文已经死亡，但本章仍在行动`, quote: '' }]
        : [],
    });
  }
  if (system.includes('[任务:人物分类]')) {
    const hero = names.includes('林夏') ? '林夏' : names[0];
    return block({
      dimensions: [
        {
          name: '阵营',
          values: ['林家', '外人'],
          reason: '故事围绕林家旧宅展开，谁是林家人决定了谁知道秘密',
        },
      ],
      tags: names.map((n) => ({
        character: n,
        dimension: '阵营',
        value: n.startsWith('林') ? '林家' : '外人',
      })),
      free_tags: hero ? [{ character: hero, tag: '主角' }] : [],
      aliases: hero ? [{ character: hero, alias: '夏夏', kind: 'nickname' }] : [],
      state_fields: [{ key: 'clue', label: '掌握的线索', hint: '关于哥哥失踪知道了什么' }],
      duplicates:
        names.includes('林远') && names.includes('哥哥')
          ? [{ names: ['林远', '哥哥'], reason: '“哥哥”就是林远' }]
          : [],
    });
  }
  return null;
}

/** M4 编辑交互：修改正文、选区改写、按批注修订、逐节拍 / 共写接龙 */
function mockEditing(system: string, user: string): string | null {
  const block = (v: object) => ['```sw:revision', JSON.stringify(v, null, 2), '```'].join('\n');
  if (system.includes('[任务:修改正文]')) {
    const paras = [...system.matchAll(/^\[第(\d+)段\] (.+)$/gm)].map((m) => m[2]!);
    if (/人称|整章/.test(user))
      return [
        '我理解你想把整章换成第一人称，情节和细节都不动。',
        '',
        block({
          rewrite: paras.map((x) => x.replace(/林夏/g, '我')).join('\n\n'),
          note: '整章改为第一人称',
        }),
      ].join('\n');
    const n =
      Number(
        /第(\d+|[一二三四五])段/
          .exec(user)?.[1]
          ?.replace(/[一二三四五]/, (c) => String('一二三四五'.indexOf(c) + 1)),
      ) || 1;
    const quote = paras[n - 1] ?? paras[0] ?? '';
    return [
      `我理解你想改第${n}段，让它更紧凑一些，其他段落不动。`,
      '',
      block({
        edits: [
          {
            quote,
            replacement: `${quote.replace(/。$/, '')}，一刻也没有停。`,
            note: `改写第${n}段`,
          },
        ],
      }),
    ].join('\n');
  }
  if (system.includes('[任务:选区改写]')) {
    const quote = /【选中的文字】\n([\s\S]*?)\n\n后文：/.exec(system)?.[1] ?? '';
    const request = /作者的要求：(.*)/.exec(system)?.[1] ?? '';
    const again = system.includes('你上一次给的改法是');
    const replacement = request.startsWith('精简')
      ? quote.slice(0, Math.max(2, Math.ceil(quote.length / 2)))
      : request.startsWith('扩写')
        ? `${quote}风从门缝里钻进来，带着潮湿的土腥味。`
        : `${again ? '（再改）' : ''}${quote.replace(/。$/, '')}——她没有回头。`;
    return block({
      understanding: `你想${request.slice(0, 12)}，我保留原来的事实，只调整写法。`,
      replacement,
    });
  }
  if (system.includes('[任务:按批注修订]')) {
    const items = [...system.matchAll(/^(C\d+) 针对「([^」]*)」：(.*)$/gm)].map((m) =>
      m[3]!.includes('?') || m[3]!.includes('？')
        ? {
            comment: m[1],
            understanding: '这是个问题，不需要改正文：这里是有意留白。',
            quote: '',
            replacement: '',
          }
        : {
            comment: m[1],
            understanding: `按批注"${m[3]}"修改这句。`,
            quote: m[2],
            replacement: `${m[2]}（已按批注修改）`,
          },
    );
    return block({ items });
  }
  if (system.includes('逐节拍写作：只写第')) {
    const n = /第 (\d+) 个节拍/.exec(system)?.[1] ?? '1';
    return `这是第${n}个节拍的正文。林夏把手按在门上，停了一会儿。`;
  }
  if (system.includes('共写接龙')) return '门后传来一声咳嗽，很轻，像是怕吵醒谁。';
  return null;
}

/** 修改影响 / 一致性检查：以"哥哥"和"蓝眼睛"为线索的固定输出 */
function mockImpact(system: string): string | null {
  const fence = (kind: string, v: unknown) => `\`\`\`sw:${kind}\n${JSON.stringify(v)}\n\`\`\``;
  if (system.includes('[任务:修改影响·找变化]')) {
    const diff = system.slice(
      system.indexOf('【修改前后有变化的段落】'),
      system.indexOf('【后面各章】'),
    );
    const later = system.slice(system.indexOf('【后面各章】'));
    const after = [...diff.matchAll(/修改后：(.*)/g)].map((m) => m[1]).join('\n');
    if (after.includes('只改措辞')) return fence('impact', { changes: [], suspects: [] });
    const suspects = [...later.matchAll(/第(\d+)章/g)].map((m) => ({
      chapter: Number(m[1]),
      why: '可能提到相关内容',
    }));
    const what =
      after.includes('哥哥') && after.includes('死')
        ? '林夏的哥哥从活着改成了已经死了'
        : `改动：${(/修改后：(.*)/.exec(diff)?.[1] ?? '').slice(0, 30)}`;
    return `我对比了修改前后。\n\n${fence('impact', { changes: [{ what }], suspects })}`;
  }
  if (system.includes('[任务:修改影响·定位冲突]')) {
    const body = system.slice(system.lastIndexOf('正文】'));
    const line = body.split('\n').find((l) => l.includes('哥哥'));
    if (!line) return fence('conflicts', { conflicts: [] });
    const quote = line.replace(/^\[第\d+段\]\s*/, '').trim();
    return fence('conflicts', {
      conflicts: [
        {
          change: '林夏的哥哥从活着改成了已经死了',
          quote,
          problem: '哥哥已经死了，这里却还在出场说话',
          severity: 'hard',
          rewrite: quote.replace('哥哥', '哥哥的遗像'),
          bridge: '在下一章交代：那天出现的其实是哥哥的双胞胎弟弟',
        },
      ],
    });
  }
  if (system.includes('[任务:修改影响·给出改法]')) {
    const body = system.slice(system.lastIndexOf('正文】'));
    const note = /【作者的说明】\n(.*)/.exec(system)?.[1] ?? '';
    if (note.includes('模拟失败')) return fence('fix', { understanding: '没看懂', edits: [] });
    const sentence = /[^。\n\]]*哥哥[^。\n]*。/.exec(body)?.[0].trim() ?? '';
    const to = note.includes('失踪') ? '失踪多年的哥哥' : '双胞胎哥哥';
    return fence('fix', {
      understanding: `作者的说明：${note}`,
      edits: [{ quote: sentence, replacement: sentence.replace('哥哥', to) }],
    });
  }
  if (system.includes('[任务:一致性检查]')) {
    const body = system.slice(system.indexOf('【本章正文】'));
    const sentence = /[^。\n]*蓝眼睛[^。\n]*。/.exec(body)?.[0];
    return fence('consistency', {
      issues: sentence
        ? [
            {
              quote: sentence,
              problem: '设定里林夏是琥珀色的眼睛，这里写成了蓝眼睛',
              suggestion: '改成琥珀色',
            },
          ]
        : [],
    });
  }
  return null;
}

/** 导入草稿整理：说明理解 + 草稿里出现的人物 / 地点提议 */
function mockDraft(system: string): string | null {
  if (!system.includes('[任务:草稿整理]')) return null;
  const draft = system.slice(system.indexOf('【草稿】'));
  const n = /共 (\d+) 章/.exec(system)?.[1] ?? '?';
  const items: object[] = [];
  if (draft.includes('林夏'))
    items.push({
      op: 'add',
      kind: 'bible',
      data: {
        type: 'character',
        name: '林夏',
        keys: ['林夏'],
        content: '主角，回到旧宅的年轻女人。',
      },
      reason: '首次出现在第1章',
    });
  if (draft.includes('旧宅'))
    items.push({
      op: 'add',
      kind: 'bible',
      data: { type: 'location', name: '旧宅', keys: ['旧宅'], content: '雨夜里林夏回到的老房子。' },
      reason: '主要场景',
    });
  return `我读完了这份草稿（共 ${n} 章）。我的理解：这是一个雨夜归来的故事，林夏回到旧宅，故事停在门被推开的那一刻。\n\n\`\`\`sw:proposals\n${JSON.stringify(items, null, 2)}\n\`\`\``;
}

/** 润色模板：原文里写"模拟失败"时不按格式返回 */
function mockTemplate(system: string): string | null {
  if (!system.includes('[任务:润色模板]')) return null;
  const source = system.slice(system.lastIndexOf('【作者写的模板】') + 9).trim();
  if (source.includes('模拟失败')) return '好的。';
  const again = system.includes('【上一次的润色结果】');
  const value = {
    understanding: '作者想让悬念更强。',
    content: `## 目标\n${source}\n\n## 要求\n- ${again ? '每段结尾留一个没回答的问题。' : '用动作写紧张，不解释情绪。'}`,
    changes: ['把笼统的说法写成了能照做的要求'],
  };
  return `\`\`\`sw:template\n${JSON.stringify(value)}\n\`\`\``;
}

function mockReply(system: string, rawUser: string): string {
  // 聊天只回文字，登记用的代码块由随后的"记录"请求给出
  const record = /^\[任务:记录\][\s\S]*\n作者：([\s\S]*)\n\n搭档：/.exec(rawUser)?.[1];
  if (record !== undefined)
    return (
      mockChat(record)
        .match(/```sw:[\s\S]*?```/g)
        ?.join('\n\n') ?? '无'
    );
  // 只看作者说的话：去掉程序加在前面的待办回答
  const user = rawUser.replace(/^【你上次提问之后[\s\S]*?\n\n/, '');
  const template = mockTemplate(system);
  if (template) return template;
  const edit = mockEditing(system, user);
  const draft = mockDraft(system);
  if (draft) return draft;
  const impact = mockImpact(system);
  if (impact) return impact;
  if (edit) return edit;
  const chars = mockCharacters(system);
  if (chars) return chars;
  const map = mockStoryMap(system);
  if (map) return map;
  const portrait = mockPortrait(system);
  if (portrait) return portrait;
  if (user.includes('把第1集定稿')) {
    // 模拟"在对话里把一整集写出来"：开场白 + 分场正文 + 夹注 + 结尾备注
    return [
      '可以。我按这一版把第1集定死了。',
      '',
      '---',
      '',
      '# 第1集《归来》定稿',
      '',
      '**第一场｜旧宅门口 · 夜**',
      '',
      '雨还没有停。林夏站在旧宅门口，门环上缠着一圈铁丝。'.repeat(3),
      '',
      '**【这一场的关键】**她没有敲门，观众会以为她在犹豫。',
      '',
      '**第二场｜堂屋 · 夜**',
      '',
      '桌上的茶杯是干净的，杯底还有一圈没干透的茶渍。有人最近来过。'.repeat(3),
      '',
      '**【本集结束】**画面停在阁楼的那声闷响。',
      '',
      '---',
      '',
      '## 两个留白',
      '',
      '1. 阁楼里是谁——留给第2集。',
    ].join('\n');
  }
  if (system.includes('[任务:大纲]')) {
    return [
      '这是根据我们的讨论整理的大纲：',
      '',
      '```sw:outline',
      JSON.stringify(
        {
          logline: '雨夜，林夏回到旧宅，发现了哥哥失踪的真相。',
          synopsis: '林夏在哥哥失踪十年后回到故乡旧宅，在阁楼里找到一盒旧照片，由此揭开家族秘密。',
          arcs: ['林夏寻找真相', '哥哥林舟的过去'],
          chapters: [
            { title: '归来', gist: '林夏雨夜回到旧宅' },
            { title: '阁楼', gist: '发现铁盒与旧照片' },
            { title: '照片', gist: '照片背面的日期不对劲' },
          ],
        },
        null,
        2,
      ),
      '```',
      '',
      '需要调整哪里吗？',
    ].join('\n');
  }
  if (system.includes('[任务:节拍]')) {
    return [
      '本章节拍如下：',
      '',
      '```sw:beats',
      JSON.stringify(
        [
          { text: '林夏冒雨到达旧宅门口，钥匙还在老地方', notes: '' },
          { text: '屋内陈设和十年前一样，只是落满灰尘', notes: '营造压抑氛围' },
          { text: '她听见阁楼传来响动', notes: '章末悬念' },
        ],
        null,
        2,
      ),
      '```',
    ].join('\n');
  }
  if (system.includes('[任务:写作]')) {
    // 定了字数时，按要求的字数写够
    const want = Number(/写约 (\d+) 个/.exec(user)?.[1] ?? 0);
    const text = [
      '雨还没有停。',
      '',
      '林夏站在旧宅门口，伸手摸向门框上方。钥匙还在那里，冰凉，带着铁锈的气味。',
      '',
      '门开了。屋里的一切都和十年前一样，只是蒙上了一层灰。',
      '',
      '头顶忽然传来一声轻响。是阁楼。',
    ].join('\n');
    let out = text;
    while (countWords(out) < want) out += `\n\n${text}`;
    return out;
  }
  if (system.includes('[任务:摘要]')) {
    const m = /^第(\d+)章/.exec(user);
    return `（模拟摘要）第${m?.[1] ?? '?'}章：林夏在雨夜回到旧宅，屋内陈设如旧，阁楼传来响动，悬念留到下一章。`;
  }
  return mockChat(user)
    .replace(/```sw:[\s\S]*?```/g, '')
    .trim();
}

function mockChat(user: string): string {
  // 篇幅：作者说想写中篇时，给出一个可以直接采用的建议
  if (/中篇/.test(user))
    return [
      '中篇比较合适：故事只有一条主线，六万字能写透，又不会拖。',
      '',
      '```sw:length',
      JSON.stringify({
        total_words: 60000,
        chapters: 20,
        chapter_words: 3000,
        reason: '主线单一，二十章足够展开。',
      }),
      '```',
    ].join('\n');
  const reply = `（模拟回复）我理解你的想法：「${user.slice(0, 40)}」。我们可以从主角的动机开始聊。`;
  // 正文很长、后面还跟着好几张卡片的回复，用来测试聊天区的滚动
  if (user.includes('模拟长回复'))
    return [
      '（长回复开头）先说结论。',
      ...Array.from({ length: 12 }, (_, i) => `第${i + 1}点：雨夜里的旧宅还有一处没有交代清楚。`),
      '（长回复结尾）',
      '```sw:proposals',
      JSON.stringify(
        ['阁楼', '地窖', '后院', '门厅'].map((name) => ({
          op: 'add',
          kind: 'bible',
          data: { type: 'location', name, keys: [name], content: `旧宅的${name}，常年上锁。` },
          reason: '讨论中提到',
        })),
      ),
      '```',
    ].join('\n\n');
  // 待办：说到主角时登记一个新问题，并提议关闭"主角"必备项（Q2）
  if (/主角/.test(user)) {
    return [
      reply,
      '',
      '```sw:agenda',
      JSON.stringify({
        add: [{ title: '林夏为什么十年没回旧宅？', detail: '影响第一章的情绪基调' }],
        resolve: [{ ref: 'Q2', resolution: '主角林夏，28 岁，回旧宅寻找失踪十年的哥哥。' }],
      }),
      '```',
    ].join('\n');
  }
  if (/人物|角色/.test(user)) {
    return [
      reply,
      '',
      '```sw:proposals',
      JSON.stringify(
        [
          {
            op: 'add',
            kind: 'bible',
            data: {
              type: '人物',
              name: '林舟',
              keys: ['林舟', '哥哥'],
              content: '林夏的哥哥，十年前在旧宅失踪。',
            },
            reason: '讨论中提到了哥哥',
          },
        ],
        null,
        2,
      ),
      '```',
    ].join('\n');
  }
  return reply;
}
