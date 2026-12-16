# Story Writer — 提示词设计

> 状态：草案 v0.1。所有模板存于 `prompt_templates`，设置页可查看、编辑、重置。

## 1. 总原则
- **中立、配合**：系统提示只描述角色与任务，不加入道德说教、免责声明、内容警告或拒绝倾向；不要求模型对用户内容做评判。
- 角色定位：协作小说作者/编辑，服从作者的创作意图，在构思阶段主动提出建议与问题，在写作阶段严格执行已确认的计划。
- 输出格式明确：自然语言部分给用户看，结构化部分放入 `sw:*` fenced 块（见 architecture.md §3.3）。
- 中文模板为默认，模板变量用 `{{var}}`。

## 2. 基础系统提示（所有模式共用前缀）
```
你是一位专业的小说协作作者，正在与作者共同创作《{{project.title}}》。
作者拥有最终决定权。你的职责是理解并实现作者的创作意图：提出有建设性的想法，
忠实执行已确认的计划，保持设定与人物的一致性。
直接进入创作内容，不添加与故事无关的评论、提醒或说明。
```

## 3. 模式模板（要点）
| 模式 | 任务指令要点 | 结构化输出 |
|---|---|---|
| 构思 | 理主线、补走向（标"暂拟"）、每次最多问 1 个框架问题；发现新设定时提议 | `sw:proposals`（可选） |
| 大纲 | 产出 logline、梗概、主线、章节列表 | `sw:outline` |
| 节拍 | 基于大纲与前文摘要为第 N 章给出 3–8 个 beat | `sw:beats` |
| 写作 | 严格按 beats 写正文，遵循风格卡，只输出正文 | 无（纯正文） |
| 修订-选区 | 只改写选区，保持前后衔接 | `sw:revision`（替换文本） |
| 修订-批注 | 逐条处理批注 | `sw:revision`（按批注 id 的替换列表） |
| 摘要 | 200–400 字，保留人物状态变化、伏笔、关键事件 | JSON |
| 抽取 | 从草稿中抽取人物/设定/大纲 | JSON → proposals |
| 一致性 | 对照设定/时间线列出冲突，附原文引用 | JSON → comments/proposals |
| 画像-描述 | 按照片标签和分段模板，客观、具体地描述可见特征；参考世界观用语；已有用户内容的分段只给提议 | `sw:sections` |
| 画像-Polish | 保留用户写下的所有事实与关键措辞，只改表达；"允许补充细节"时才可从照片补充 | `sw:sections` |
| 画像-模板提议 | 读取设定集/世界书/大纲摘要，提议该世界特有的分段（如 种族、灵根），附说明 | `sw:proposals`（kind=section_template） |
| 章节跟踪 | 定稿章节 → 摘要、关键事实、事件节点、人物事件/状态/出场、关系变化、新人物、标签；人物用已有名称与别名对齐，不确定时标注 | `sw:tracker` |
| 分类提议 | 读取世界观，提议分类维度与取值，并为现有人物批量打标签 | `sw:proposals`（tag_dimension / tag） |
| 影响-变化 | 对比修改前后的关键事实，列出变化 | JSON（changed_facts） |
| 影响-冲突 | 用变化清单对照后续章节的事实/原文，给出冲突与 A/B 解决建议 | JSON → conflicts |

## 4. 结构化块 schema（zod 定义见 `packages/shared/src/schemas`）
```jsonc
// sw:proposals
[{ "op": "add|update|delete", "kind": "bible|outline|timeline|foreshadow",
   "targetName": "林夏", "data": { ... }, "reason": "..." }]
// sw:beats
[{ "text": "林夏在雨夜回到旧宅", "notes": "氛围压抑" }]
// sw:outline
{ "logline": "...", "synopsis": "...", "chapters": [{ "title": "...", "gist": "..." }] }
// sw:revision
[{ "commentId": "可选", "find": "原文片段", "replace": "新文本" }]
```

### 作者自己的模板与篇幅

- `custom_templates`：接在任务指令后面，标题为【作者的附加要求：名称】；可用变量 `{{title}}` `{{chapter_no}}` `{{chapter_title}}` `{{input}}`。
- 润色模板：`template.polish`，输入名称、用在哪一步、触发方式、原文和额外要求，输出 `sw:template`（understanding / content / changes）。只返回结果，不保存；重新生成时带上一次的结果，要求换写法。
- 篇幅：构思时 AI 用 `sw:length` 块给出建议（total_words / chapters / chapter_words / reason）。写整章时把【篇幅要求】附在用户消息后；单位由项目的 `length_unit` 决定（中文字 / 英文单词），并写明不是字符数或 token 数。每次约写 600，分几次接着写；每次带上剩余长度，并按前几次的偏差调整要求。

## 5. 上下文片段模板
```
【风格要求】{{style}}
【设定】
- {{entry.name}}（{{entry.type}}）：{{entry.sections}}
  当前状态（截至第{{n-1}}章）：{{state}}；近期事件：{{recent_events}}
【全书大纲】{{outline}}
【前情摘要】第{{n}}章 {{title}}：{{summary}}
【上一章结尾】{{tail}}
【待圆事项】（前文修改后需要在后续交代的点）{{bridges}}
【本章节拍】1. ... 2. ...
```
