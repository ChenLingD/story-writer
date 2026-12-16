# Story Writer — 架构设计

> 状态：草案 v0.1 · 2026-12-05

## 1. 总览

```
┌──────────────────────── Browser (localhost:5173) ────────────────────────┐
│  apps/web  React + TipTap                                                │
│  ┌──────────────┐  ┌────────────────────────────────────────────────┐   │
│  │ Chat 面板     │  │ Artifact 面板：章节目录 | 正文 | 大纲 | 设定集 ... │   │
│  └──────┬───────┘  └──────────────────────┬─────────────────────────┘   │
└─────────┼──────────────── REST + SSE ─────┼─────────────────────────────┘
          ▼                                  ▼
┌──────────────────────── apps/server (Hono, localhost:8787) ──────────────┐
│ routes/  ──►  harness/                                                   │
│              ├─ orchestrator   (模式状态机，处理一次"回合")               │
│              ├─ modes/*        (brainstorm/outline/beats/write/revise)    │
│              ├─ context/       (assembler, token 估算, 裁剪, 快照)        │
│              ├─ proposals/     (解析, 存储, 应用)                        │
│              └─ summarizer / consistency                                 │
│           llm/  (LLMProvider 接口, OpenAI 兼容适配器, Mock)               │
│           db/   (node:sqlite, migrations, repositories)                  │
│           io/   (ST 导入, 草稿切分, 导出, zip 备份)                       │
└──────────────────────────────────────────────────────────────────────────┘
          │
          ▼  data/story.db  (SQLite, 本地)
```

`packages/shared`：前后端共享的 TS 类型、zod schema、ST 格式解析器、章节切分器（纯函数，便于单测）。

## 2. 技术栈
| 层 | 选型 | 理由 |
|---|---|---|
| 前端 | Vite + React + TS | 生态成熟，开发快 |
| UI | Tailwind + shadcn/ui | 可定制，组件齐全 |
| 状态 | Zustand + TanStack Query | UI 状态与服务端状态分离 |
| 编辑器 | TipTap (ProseMirror) | 气泡菜单、自定义 mark（批注）、decorations（diff） |
| 故事图 | React Flow (xyflow) + elkjs | 可拖拽节点/连线的主流方案；ELK 负责自动分层排版 |
| 人物关系图 | React Flow + d3-force | 与故事图共用交互组件，关系网用力导向布局 |
| 后端 | Node 26 + Hono | 轻量、TS 友好、原生 SSE |
| 数据库 | `node:sqlite` | 内置，无需 Windows 原生编译 |
| LLM | `openai` SDK + 自定义 baseURL | 覆盖 DeepSeek 等所有 OpenAI 兼容服务 |
| 校验 | zod | 前后端共享 schema |
| 测试 | Vitest, Playwright | 单测 + E2E |
| 包管理 | npm workspaces | 本机已有 npm，无需 pnpm |

## 3. Harness 核心

### 3.1 一次"回合"(Turn) 的流程
1. 前端 `POST /api/projects/:id/turns`，携带：会话 id、父消息 id、模式、用户输入、可选目标（章节 id、选区、批注 ids）。
2. `orchestrator` 选择对应 `mode` 模块。
3. `context.assemble(mode, target)` 生成 messages + 快照（记录每段来源与 token 数）。
4. `llm.stream()` 流式输出，经 SSE 推给前端；写作模式下同时推送到 artifact。
5. 结束后 `mode.parse(output)`：
   - 拆分"给用户看的文本" 与 "结构化块"（大纲 / beats / 提议 / 修订结果）。
   - 结构化块入库（proposals 为 pending；beats/大纲为未确认草稿；正文为新章节版本）。
6. 保存 assistant 消息（关联快照 id）。

### 3.2 Mode 模块接口
```ts
interface Mode {
  id: 'brainstorm' | 'outline' | 'beats' | 'write' | 'revise';
  taskRoute: TaskKind;                 // 决定使用哪个模型
  contextSpec(target): ContextSpec;    // 需要哪些上下文片段、各自预算
  buildPrompt(ctx, input): ChatMessage[];
  parse(output: string): ParsedResult; // 宽松解析，失败返回 { raw, errors }
  apply?(parsed, target): Promise<void>;
}
```

### 3.3 结构化输出协议
模型在自然语言回复后附加 fenced 块，例如：
````
```sw:proposals
[{"op":"add","kind":"bible","data":{"type":"character","name":"林夏",...}}]
```
````
块类型：`sw:outline`、`sw:beats`、`sw:proposals`、`sw:revision`。写作模式下正文直接为纯文本输出，不需要包装。
解析：提取块 → JSON 宽松修复（尾逗号、单引号、截断补全）→ zod 校验 → 失败则保留原文、标记错误，UI 提供"重试解析/重新生成"。
若 provider 支持 `response_format: json_object`，纯结构化任务（摘要、抽取、一致性检查）启用之。

### 3.4 上下文组装器
- 片段按优先级排列（高→低）：系统提示、当前任务指令、beats、风格卡、常驻设定、命中设定、大纲、最近章节原文、前文摘要、对话历史。
- 关键词匹配：大小写不敏感的子串匹配，支持 ST 风格正则（`/.../flags`），支持次关键词 AND/NOT 逻辑（M2 起）。
- token 估算：中文按字符 ≈ 1 token、其他按 ~4 字符/token 粗估，可后续接入 tokenizer。
- 超预算时从低优先级片段截断（摘要取最近的、历史取最近的、原文取末尾）。
- 快照：保存每个片段的来源、内容哈希、token 数，用于"本次发送内容"预览与调试。
- 关键词扫描范围（M2）：本次输入、最近 4 条对话、本章节拍、本章标题与大纲要点、上一章末尾 1500 字、本章末尾 2000 字。设定预算默认 8000 tokens，前情摘要 6000 tokens（超出时保留最近的章节）。
- 定稿建议（FR-7 触发 2）由 harness 用固定的短语规则识别作者输入（"下一章""定稿""差不多可以写了""这章就这样"等），不依赖模型输出，结果稳定可测；只在存在"有正文但未定稿"的章节时出现卡片。

### 3.4x 待办（未定问题与阶段必备项）
- "还没定的事"由 harness 存在 `agenda_items` 里，不依赖对话上下文记忆：未决问题（构思 / 大纲模式）和已定结论（所有模式，预算 2000 tokens，最近的优先）每次注入上下文。
- 作者在待办页的回答不在对话记录里：上次 AI 回复之后处理掉的问题，会跟在下一次输入前面发给模型（`agenda_answers`）。
- 模型输出 `sw:agenda`：`{"add": [{title, detail}], "resolve": [{ref: "Q3", resolution}], "drop": [{ref: "Q4", reason}]}`。新问题直接登记（和任何已有问题同名的不再登记，每次最多 5 个）；`resolve` / `drop` 直接关闭未决的项并记下消息 id，对话里显示结果、可撤销；已关闭的项不会被覆盖。逐项校验，漏写编号时按标题对应。旧版本留下的 `kind=agenda` 待确认提议仍可处理。
- 先框架后细节：`add` 的每一项带 `level`（`frame|detail`）。`detail`，以及同时等待回答的 AI 提问超过 3 个时多出来的，存成 `stage=writing`（界面上的"写到时再定"）：不计入待办数量，构思时只告诉模型不要问，规划节拍和写正文时告诉模型这些由它发挥。提示词里的 `FRAME_RULES` 定义什么算框架问题；跟在输入后面的提醒（`reminder`）随进度变化：搭框架、打磨框架、已开写、整理大纲。
- 跳过的必备项不等于定下：上下文会写明哪些被跳过，让模型自己先拟走向，而不是当成已有结论或回头追问。
- 阶段完成度：构思必备 6 项全部定下或跳过 = 构思就绪。界面进度条显示 n/6，就绪后强调"整理成大纲"；上下文里也告诉模型就绪状态，让它提醒作者。
- 界面"在哪一步"由前端根据数据推断（有无大纲 / 章节 / 节拍是否确认 / 是否有正文 / 是否定稿），不调用模型。

### 3.4a 人物画像
- 图片上传到后端，存为 `data/images/<project>/<sha256>.<ext>`，数据库只存元数据；前端通过 `/api/images/:id` 读取。
- 发送给视觉模型时，按 OpenAI 兼容格式以 `image_url`（base64 data URL）放入消息；大图先在后端缩放（如长边 1568px）以节省 token。
- "AI 描述"、"Polish"、"模板分段提议"是三个独立的小任务，不经过 chat 会话，但仍记录上下文快照和修订。
- 图片只能放在 user/system 消息中（DeepSeek 等服务商对 assistant 消息中的图片返回 400），对话历史回放时把图片留在原 user 消息里。
- DeepSeek（2026-12 核实）：`deepseek-flash` 支持图片输入（OpenAI 兼容 `image_url`，支持 base64 data URL，`detail` 可选 low/high/original/auto），`deepseek-v4-pro` 不支持。默认路由建议：视觉描述 → deepseek-flash，写作 → pro 或 flash 由用户选。
- Polish 的结果以 `sw:sections` 块返回 `{sectionKey: newContent}`，前端做逐段 diff。

### 3.4b 章节定稿后的跟踪任务（Chapter Tracker）
章节定稿时依次做三件事，**互相独立**（任何一步失败不影响定稿和其他步骤）：
1. 摘要（`summarize`，FR-7）；
2. 故事图提取（`map.extract` → `sw:storymap`，FR-20）：事件、伏笔、连线作为建议；
3. 人物跟踪（`characters.track` → `sw:characters`，FR-19）：出场人物、经历、状态变化、关系变化、新人物、矛盾。
- 实现时没有合成一次大调用：拆开后每个结构化块更小，弱模型更容易输出合法 JSON，也能单独重试。
- 每步都按正文内容哈希去重，同一版本不重复调用模型。
- 人物跟踪的自动写入部分（经历、状态、出场）归入一个 `update_batch`，可整批撤销；关系变化、新人物是建议。出场次数由程序按名字 / 关键词 / 别名数，不靠模型。
- 跟踪时注入人物截至上一章的状态和仍成立的关系（编号 R1…），模型据此报告变化与矛盾。

### 3.5 任务路由
`TaskKind = chat | outline | beats | write | revise | summarize | extract | consistency | vision_describe | polish`，
每类在设置中映射到 `(providerProfileId, model, params)`，未配置时回落到默认。

## 4. 版本模型
- `chapter_versions` 为不可变记录，`parent_version_id` 形成每章的版本链/树。
- `story_branches.heads`：`{ chapterId: versionId }` 映射 + `outline_version_id`。当前编辑总是写到"当前分支"的 head。
- Fork = 复制 heads 映射成为新分支（写时复制，零内容拷贝）。
- 恢复旧版本 = 以旧内容创建新版本并更新 head。
- 手动编辑：前端防抖（如 3s 无输入或切换章节）后保存；同一会话内连续手动保存可合并到同一"手动版本"直到 AI 写入或显式快照，避免版本爆炸。

## 5. 对话树
- `messages.parent_id` 构成树；`conversations.active_leaf_id` 记录当前路径的叶子。
- 重新生成 = 同一 parent 下新建 assistant 兄弟；编辑用户消息 = 同一 parent 下新建 user 兄弟。
- 渲染 = 从 active leaf 回溯到根。

## 6. API 概览（REST + SSE）
```
GET/POST        /api/providers            PUT/DELETE /api/providers/:id
POST            /api/providers/:id/test   GET /api/providers/:id/models
GET/POST        /api/projects             GET/PUT/DELETE /api/projects/:id
GET/POST        /api/projects/:id/chapters        PUT/DELETE .../chapters/:cid
GET/POST        .../chapters/:cid/versions        POST .../versions/:vid/restore
GET/PUT         /api/projects/:id/outline         GET/PUT .../chapters/:cid/beats
CRUD            /api/projects/:id/bible
GET/PUT         /api/projects/:id/section-templates/:entryType   POST .../suggest (AI 提议分段)
CRUD            /api/bible/:entryId/sections      GET .../sections/:sid/revisions
POST            /api/bible/:entryId/images (multipart)   PUT/DELETE /api/images/:id   GET /api/images/:id
POST            /api/bible/:entryId/describe   (SSE；body: sectionKeys, imageIds)
POST            /api/bible/:entryId/polish     (SSE；body: sectionKeys, preset|instruction, allowNewDetails)
GET             /api/bible/:entryId/export/st-card  (PNG)
GET             /api/projects/:id/characters?branch=&view=group|graph|table&asOfChapter=
CRUD            /api/projects/:id/tag-dimensions    POST .../tag-dimensions/suggest
CRUD            /api/projects/:id/relations         CRUD .../state-fields
GET             /api/characters/:entryId/{events,states,appearances}?branch=&asOfChapter=
GET/POST        /api/projects/:id/update-batches    POST .../update-batches/:bid/undo
GET             /api/projects/:id/storymap?branch=&view=narrative|story_time
CRUD            /api/projects/:id/storymap/{nodes,edges}     PUT .../storymap/layout
GET             /api/projects/:id/storymap/diff?a=branchA&b=branchB
CRUD            /api/projects/:id/comments   (target_kind = chapter|node|edge)
GET/POST        /api/projects/:id/proposals       POST .../proposals/:pid/{accept,reject}
POST            /api/projects/:id/turns    (SSE 流)
POST            /api/projects/:id/import/{worldbook,charcard,draft}
GET             /api/projects/:id/export?format=md|txt|zip
```

## 7. 安全与隐私
- 服务只监听 `127.0.0.1`。
- API key 存 SQLite，读取接口返回掩码；可选后续接入 Windows Credential Manager。
- 日志不打印 key 和完整 prompt（可在调试模式开启 prompt 日志到本地）。

## 8. 目录结构
```
story_writter/
  package.json            (workspaces)
  apps/
    server/src/{index.ts, routes/, harness/, llm/, db/, io/}
    web/src/{app/, components/, features/{chat,artifact,bible,settings}/, lib/}
  packages/shared/src/{types/, schemas/, sillytavern/, draft/}
  tests/fixtures/
  data/                   (运行时数据库，git 忽略)
  docs/
```
