import { tr } from '../../i18n';

export interface PromptInfo {
  label: string;
  group: string;
  /** 什么时候会用到这个模板 */
  when: string;
}

const G = {
  base: tr('所有任务共用'),
  plan: tr('聊构思、定大纲'),
  write: tr('写正文'),
  edit: tr('改正文'),
  final: tr('定稿之后'),
  people: tr('人物'),
  check: tr('导入与检查'),
};

export const PROMPT_GROUPS = Object.values(G);

export const PROMPT_INFO: Record<string, PromptInfo> = {
  'system.base': {
    label: tr('基础系统提示'),
    group: G.base,
    when: tr('每次请求都会带上，规定 AI 的身份和工作方式。'),
  },
  'mode.brainstorm': {
    label: tr('构思聊天'),
    group: G.plan,
    when: tr('在左边对话框里直接发消息时。'),
  },
  'mode.record': {
    label: tr('聊完后登记'),
    group: G.plan,
    when: tr('每次聊天回复之后，单独记下你定好的设定、结论和篇幅。'),
  },
  'mode.outline': { label: tr('整理大纲'), group: G.plan, when: tr('点"整理成大纲"时。') },
  'mode.beats': { label: tr('规划节拍'), group: G.write, when: tr('让 AI 规划一章的节拍时。') },
  'mode.write': {
    label: tr('按节拍写整章'),
    group: G.write,
    when: tr('节拍确认之后写正文时。'),
  },
  'mode.write_quick': {
    label: tr('直接写整章'),
    group: G.write,
    when: tr('没有确认节拍、直接写正文时（包括"直接写"节奏）。'),
  },
  'mode.write_freeform': {
    label: tr('接着往下写'),
    group: G.write,
    when: tr('在章末续写，或用"自由续写"节奏时。'),
  },
  'mode.write_beat': {
    label: tr('一次写一个节拍'),
    group: G.write,
    when: tr('用"逐节拍"节奏写作时。'),
  },
  'mode.write_cowrite': {
    label: tr('共写接龙'),
    group: G.write,
    when: tr('用"共写接龙"节奏，轮到 AI 接一段时。'),
  },
  'mode.revise': {
    label: tr('在对话里改正文'),
    group: G.edit,
    when: tr('在对话里要求修改当前章时，例如"把第二段改成第一人称"。'),
  },
  'edit.selection': {
    label: tr('改选中的文字'),
    group: G.edit,
    when: tr('在正文里选中一段，让 AI 改写时。'),
  },
  'edit.comments': {
    label: tr('按批注修订'),
    group: G.edit,
    when: tr('点"按批注修订"时。'),
  },
  'mode.summarize': {
    label: tr('章节摘要'),
    group: G.final,
    when: tr('定稿时生成摘要，写后面章节时靠它记住前情。'),
  },
  'map.extract': {
    label: tr('故事图：提取事件'),
    group: G.final,
    when: tr('定稿后把关键事件和伏笔放进故事图时。'),
  },
  'map.revise': {
    label: tr('故事图：按批注修订'),
    group: G.final,
    when: tr('在故事图上写了批注，让 AI 修改时。'),
  },
  'characters.track': {
    label: tr('跟踪人物变化'),
    group: G.final,
    when: tr('定稿后记录每个人物的经历、状态和关系时。'),
  },
  'characters.classify': {
    label: tr('建议人物分类'),
    group: G.people,
    when: tr('在人物页点"AI 建议分类"时。'),
  },
  'portrait.describe': {
    label: tr('按照片描述人物'),
    group: G.people,
    when: tr('上传参考照片后点"AI 描述"时。'),
  },
  'portrait.polish': {
    label: tr('润色人物设定'),
    group: G.people,
    when: tr('在人物分段上点"润色"时。'),
  },
  'template.polish': {
    label: tr('润色自己的模板'),
    group: G.check,
    when: tr('写自己的模板时点"✨ AI 润色"。'),
  },
  'portrait.split': {
    label: tr('把设定拆到分段'),
    group: G.people,
    when: tr('把一整段人物描述拆成外貌、性格等分段时。'),
  },
  'portrait.template': {
    label: tr('建议人物分段'),
    group: G.people,
    when: tr('让 AI 建议这个世界特有的人物分段时。'),
  },
  'import.extract': {
    label: tr('整理导入的草稿'),
    group: G.check,
    when: tr('导入草稿后让 AI 整理人物和设定时。'),
  },
  'impact.analyze': {
    label: tr('找出改动影响哪些章'),
    group: G.check,
    when: tr('改了前面的章节，检查对后文的影响时（第一步）。'),
  },
  'impact.locate': {
    label: tr('定位有冲突的原文'),
    group: G.check,
    when: tr('检查对后文的影响时（第二步，逐章查找）。'),
  },
  'impact.fix': {
    label: tr('给出冲突的改法'),
    group: G.check,
    when: tr('在时间线的冲突上点"改后文"或"改前文"，让 AI 给出改法时。'),
  },
  'check.consistency': {
    label: tr('一致性检查'),
    group: G.check,
    when: tr('点正文上方的"🔍 一致性"时。'),
  },
};

/** 模板变量的含义 */
export const VAR_INFO: Record<string, string> = {
  title: tr('书名'),
  chapter_no: tr('章号'),
  chapter_title: tr('章节标题'),
  beat_no: tr('第几个节拍'),
  beat_total: tr('一共几个节拍'),
  beat_text: tr('这个节拍的内容'),
  input: tr('你在对话框里写的补充要求'),
  request: tr('你对选中文字的要求'),
  style: tr('风格卡内容'),
  characters: tr('人物列表和状态'),
  before: tr('选区前面的文字'),
  after: tr('选区后面的文字'),
  quote: tr('选中的文字'),
  previous: tr('上一次的改法（点"再调整"时）'),
  comments: tr('你写的批注'),
  text: tr('本章正文'),
  chapter: tr('本章正文'),
  existing: tr('已有的设定'),
  draft: tr('草稿全文'),
  file_name: tr('草稿文件名'),
  chapter_count: tr('草稿的章数'),
  excerpt_note: tr('草稿太长时的节选说明'),
  later_count: tr('后面还有几章'),
  later: tr('后面各章的摘要'),
  diff: tr('修改前后有变化的段落'),
  source_no: tr('改动的是第几章'),
  changes: tr('这次改动带来的变化'),
  bible: tr('相关设定'),
  summaries: tr('前文摘要'),
  name: tr('人物名字'),
  sections: tr('要处理的分段'),
  detail_rule: tr('是否允许补充细节'),
  instruction: tr('你的具体要求'),
  premise: tr('作品简介'),
  profile: tr('人物完整档案'),
  content: tr('要拆分的原文'),
  type_label: tr('条目类型'),
  outline: tr('全书大纲'),
  plotlines: tr('剧情线列表'),
  nodes: tr('故事图里已有的节点'),
  edges: tr('故事图里已有的连线'),
  chapters: tr('章节列表'),
  fields: tr('状态字段'),
  relations: tr('已有的人物关系'),
  dimensions: tr('已有的分类维度'),
  world: tr('世界设定'),
};

/** 自己写模板时能用的变量 */
export const CUSTOM_VARS = ['title', 'chapter_no', 'chapter_title', 'input'] as const;

export interface TemplateExample {
  name: string;
  mode: 'brainstorm' | 'beats' | 'write' | 'revise';
  usage: 'button' | 'always';
  content: string;
}

/** 现成的例子：点一下填进表单，改成自己的 */
export const TEMPLATE_EXAMPLES: TemplateExample[] = [
  {
    name: tr('悬疑写法'),
    mode: 'write',
    usage: 'always',
    content: tr(
      '## 目标\n让读者一直想知道接下来发生什么。\n\n## 要求\n- 每个场景至少留下一个没解释的细节。\n- 人物知道的事，不要直接告诉读者，用动作和停顿暗示。\n- 章末停在一个新的疑问上，不要总结。\n\n## 不要\n- 不要用"突然""竟然"制造惊吓。',
    ),
  },
  {
    name: tr('挑毛病'),
    mode: 'brainstorm',
    usage: 'button',
    content: tr(
      '## 目标\n以挑剔的读者身份，读第{{chapter_no}}章《{{chapter_title}}》。\n\n## 要求\n- 找出 3 个最影响阅读的地方：哪里拖沓、哪里看不懂、哪里人物行为说不通。\n- 每个问题引用原文的一句话，说明为什么，再给一个具体的改法。\n- 不用夸奖，也不要直接改正文。\n\n## 特别留意\n{{input}}',
    ),
  },
  {
    name: tr('加强对话'),
    mode: 'revise',
    usage: 'button',
    content: tr(
      '## 目标\n让本章的对话更像真人说话。\n\n## 要求\n- 只改对话和紧挨着对话的动作描写，其他不动。\n- 每个人物说话的方式要有区别，符合设定集里的说话方式。\n- 删掉只是在向读者解释设定的台词。',
    ),
  },
];
