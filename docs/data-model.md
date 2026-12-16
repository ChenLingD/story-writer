# Story Writer — 数据模型

> 状态：草案 v0.1 · SQLite（`node:sqlite`）。id 使用 ULID 文本；时间为 ISO 字符串；JSON 字段以 TEXT 存储。

## 配置
**provider_profiles**
| 列 | 类型 | 说明 |
|---|---|---|
| id | TEXT PK | |
| name | TEXT | 显示名 |
| kind | TEXT | `openai_compatible`（预留 `anthropic`） |
| base_url | TEXT | 如 `https://api.deepseek.com` |
| api_key | TEXT | 仅后端可读 |
| default_model | TEXT | |
| params | JSON | temperature, top_p, max_tokens 等 |
| model_capabilities | JSON | `{ "<model>": { vision: bool, json_mode: bool } }`，测试时检测，可手动改 |

**task_routes**：`task_kind` PK, `provider_id`, `model`, `params` JSON。

**prompt_templates**：`key` PK, `content`, `is_custom`（可重置为内置默认）。

## 项目与故事线
**projects**：id, title, description, language, `default_pace`(`planned|beat_by_beat|cowrite|freeform|quick`，默认 `planned`), `custom_system_prompt`, created_at, updated_at, `current_branch_id`

**story_branches**：id, project_id, name, `parent_branch_id`, `heads` JSON（`{chapterId: versionId}`，键也决定这条线有哪些章节）, `outline_version_id`, `chapter_status` JSON（`{chapterId: status}`，章节状态按线区分）, created_at
> 分出新线时复制 heads、chapter_status、outline_version_id，以及该线的 beat_plans、chapter_summaries 和当前对话路径；版本内容共享，写入时才产生新版本。设定集、风格卡、待办是项目级的，所有线共用。
> 迁移 011 加 `redo` JSON（`{chapterId: [versionId…]}`）：撤销时 head 退回 parent_version_id，被撤掉的版本进重做栈；任何新写入清空该章的重做栈。手动编辑不再合并进已经有子版本的版本（避免改写撤销前的历史）。

**chapters**：id, project_id, order_index, title, status(`empty|planning|draft|final`), `pace`（为空时使用项目默认）, created_at
> 章节本身跨分支共享"身份"；内容由分支 heads 指向的版本决定。分支中新增章节只会出现在该分支 heads 中。

**chapter_versions**：id, chapter_id, parent_version_id, content (TipTap JSON 或 Markdown), plain_text, word_count, source(`ai|manual|import|restore|revise`), note, created_at

**chapter_summaries**：id, chapter_id, branch_id, chapter_version_id, `content_hash`（生成时正文的哈希，用于跳过重复生成）, summary, model, `locked`（用户手动编辑过，自动流程不覆盖）, created_at, updated_at — UNIQUE (chapter_id, branch_id)，每章每条故事线只保留当前一份
> 是否过期 = 当前 head 版本正文哈希 ≠ content_hash，查询时计算，不单独存。

**chapter_facts**：id, summary_id, chapter_id, kind(`character_state|relation|location|item|event|knowledge|foreshadow`), subject, fact, story_time
> 关键事实清单，随摘要一起生成。

## 修改影响（迁移 012）
**change_records**：id, project_id, branch_id, chapter_id, base_version_id（修改前的版本）, checked_version_id, status(`unchecked|checking|checked|reverted`), changes JSON（`[{what}]`，AI 找出的事实变化）, error, created_at, updated_at, checked_at
> 改了某章、且后面还有已写章节时记一条；同一章检查前的多次修改合并为一条（第一次修改不并入旧版本，保证修改前的内容留在历史里）。处理冲突本身写入的正文（改后文、撤回）不记录。
> 目前只追踪正文修改；设定、故事图节点等其他目标的修改影响以后再加。

**conflicts**：id, project_id, branch_id, change_id, source_chapter_id, chapter_id, change, quote, problem, severity(`hard|maybe|note`), rewrite, bridge, status(`open|rewritten|bridged|kept|reverted`), resolution, created_at, resolved_at

**bridges**（待圆事项）：id, project_id, branch_id, conflict_id（可空，手动添加时为空）, after_chapter_id（这一章之后的章节需要圆）, text, status(`open|done`), created_at, resolved_at
> status=open 的待圆事项在规划节拍、写作、修订 after_chapter 之后的章节时加入上下文。分出故事线时复制未处理的冲突和待圆事项。

**beat_plans**：id, chapter_id, branch_id, beats JSON（`[{id, text, notes}]`）, confirmed BOOL, progress INT（逐节拍已写到第几个，迁移 010）, created_at

**outline_versions**：id, project_id, parent_id, data JSON（`{logline, synopsis, arcs[], chapters:[{title, gist}]}`）, created_at

## 设定
**bible_entries**：id, project_id, type(`character|location|faction|item|lore|other`), name, keys JSON, secondary_keys JSON, selective_logic(`and_any|and_all|not_any|not_all`), content, constant BOOL, priority INT, enabled BOOL, source(`manual|ai|st_worldbook|st_card|draft`), source_meta JSON（保留原始 ST 字段便于回导）, notes, updated_at

> bible_entries.content 保留为"未分段的旧内容/导入原文"，实际内容以 bible_sections 为准；上下文组装时按分段拼接。

**section_templates**：(project_id, entry_type) 主键, sections JSON（`[{key, label, hint, origin: default|world|user, inject: always|on_keyword|never, keywords}]`，数组顺序即显示顺序）, updated_at
**custom_templates**：id, project_id（空 = 所有项目）, name, mode, usage(`button|always`), content, enabled, created_at, updated_at —— 作者自己的模板，附加在任务指令后面。篇幅：projects.target_words / chapter_words / length_unit（zh 中文字 / en 英文单词），chapters.target_words（单章优先）。

> 每个项目、每种条目类型一份模板；没有行时用内置默认（人物：外貌 / 体态与穿着 / 说话方式 / 性格 / 背景 / 人际关系；其他类型默认不分段）。AI 建议的新分段由作者挑选后加入，origin=world。

**bible_sections**：id, entry_id, key（对应模板 key，或条目自定义 key）, label, content, order_index, custom BOOL（条目自己加的分段）, hidden BOOL, inject(`inherit|always|on_keyword|never`), current_revision_id, pending_content / pending_source / pending_instruction（AI 描述、Polish、拆分的待确认结果，每段最多一份）, updated_at, UNIQUE(entry_id, key)
> 分段行在第一次写入时才创建。

**section_revisions**：id, section_id, parent_revision_id, content, source(`manual|ai_describe|ai_polish|ai_split|import|restore`), instruction（Polish 选项或自定义指令）, model, created_at
> 每次手动保存（10 分钟内连续手改合并为一条）、接受 AI 结果、回退都产生一条修订，可回到任意一次。

**character_images**：id, entry_id, file_name（存于 `data/images/<project>/<hash>.<ext>`）, mime, width, height, label(`face|full_body|hands|feet|outfit|hair|custom`), custom_label, note, target_section_keys JSON, order_index, created_at

## 人物管理（FR-19）
**character_aliases**：id, entry_id, alias, kind(`name|nickname|title|other`)
> 同时参与关键词匹配（与 bible_entries.keys 合并）。

**tag_dimensions**：id, project_id, name（如"种族"）, values JSON（`[{value, color}]`）, origin(`world|user`), linked_section_key（可选，关联画像分段）, order_index, status(`active|proposed`), reason

**character_tags**：id, project_id, entry_id, dimension_id（自由标签为空）, value, source(`ai|manual`), status(`active|proposed`), reason
> 每个维度每人只有一个生效取值；AI 建议的取值在接受时替换旧值。

**character_relations**：id, project_id, branch_id, origin_id, from_entry_id, to_entry_id, type(`family|lover|mentor|friend|ally|enemy|superior|custom`), label, directed BOOL, since_chapter_id, until_chapter_id（为空表示持续）, note, source, status(`active|proposed`), replaces_id, reason, batch_id
> 关系变化 = 结束旧记录（until_chapter_id）并新建一条记录。AI 建议的变化带 replaces_id，接受时旧关系在新关系开始的那一章结束；只有 until 的建议表示"关系结束"。

**state_field_templates**：id, project_id, key, label, hint, origin(`default|world|user`), order_index, status — 默认字段：所在位置、生死/健康、情绪状态、持有的重要物品、已知的秘密、所属阵营

**character_events**：id, project_id, branch_id, entry_id, chapter_id, story_node_id（可空，关联故事图）, content, importance INT, anchor JSON, source(`ai|manual`), status, origin_id, batch_id, created_at

**character_states**：id, project_id, branch_id, entry_id, field_key, value, chapter_id（从哪章起生效）, source, status, origin_id, batch_id, created_at
> 某人第 N 章的状态 = 每个 field_key 取 chapter 顺序 ≤ N 的最新一条。

**character_appearances**：branch_id, entry_id, chapter_id, mention_count — 主键 (branch_id, entry_id, chapter_id)

**update_batches**：id, project_id, branch_id, chapter_id, kind(`chapter_final`), content_hash, summary JSON（更新了哪些人物/多少条、发现的矛盾）, undone BOOL, created_at
> 每次自动跟踪产生一个批次，支持一键查看和撤销整批（删除这批的经历、状态和未处理的建议）。

**character_suggestions**：id, project_id, branch_id, kind(`new|merge`), payload JSON, reason, status(`pending|accepted|rejected`), batch_id, created_at
> 新人物（接受后建设定集条目，可先改名字和简介）与疑似重复人物的合并建议。

**projects.character_settings**：JSON `{events_need_confirm, states_need_confirm}`（迁移 009）
> 关系、经历、状态、出场、批次随故事线复制；维度、标签、别名全项目共享。

**style_guides**：project_id PK, data JSON（`{voice, pov, tense, pacing, banned:[], samples:[]}`）

## 故事图（替代原 timeline_events 表，迁移 008）
**story_nodes**：id, project_id, branch_id, `origin_id`（fork 时复制前的节点 id，用于分支对比）, kind(`event|foreshadow`), title, description, chapter_id, anchor JSON `{quote}`（正文定位，提取时校验原文中确实存在）, story_time（文本）, story_time_sort REAL（可空）, character_ids JSON, importance 1–3, plotline, source(`ai|manual`), status(`active|proposed`), pending JSON（按批注修订的修改建议，含 note）, reason, content_hash, created_at, updated_at

**story_edges**：id, project_id, branch_id, origin_id, from_node_id, to_node_id（节点删除时级联）, kind(`sequence|cause|foreshadow|conflict`), label, source, status(`active|proposed|remove`), reason, created_at

**node_layouts**：branch_id, node_id, view(`narrative|story_time`), x, y, pinned — 主键 (branch_id, node_id, view)；没有记录的节点自动排版

**map_comments**：id, branch_id, target_kind(`node|edge`), target_id, text, resolved, created_at

**map_extractions**：(branch_id, chapter_id) → content_hash，记录哪一版正文已经提取过

> AI 建议不进通用 proposals 表：新节点/连线以 status=proposed 存在图上，对已有节点的修改放在 pending，删除连线标 status=remove，都由作者在图上确认。
> 分支：fork 时把节点、连线、位置、批注复制到新分支，新记录的 origin_id 指向原记录（已有 origin 的沿用）。
> 对比两条故事线 = 按 `origin_id ?? id` 配对，content_hash 不同即为"改变"，没有配对即为"新增/删除"。
> 分叉位置取 story_branches.fork_point。

**foreshadows**：id, project_id, content, planted_chapter_id, payoff_chapter_id, status(`open|paid|dropped`)

## 对话
**conversations**：id, project_id, branch_id, title, active_leaf_id, created_at

**messages**：id, conversation_id, parent_id, role(`user|assistant|system`), mode, content, parsed JSON, target JSON（章节/选区/批注）, context_snapshot_id, model, token_usage JSON, created_at

**context_snapshots**：id, segments JSON（`[{kind, refId, tokens, hash, truncated}]`）, total_tokens, created_at

## 协作物
**agenda_items**（待办）：id, project_id, ref_no（项目内编号，显示为 Q{n}，模型用它引用）, stage(`brainstorm|outline|writing`), checklist_key（阶段必备项的固定键，普通问题为空）, required BOOL, title, detail, status(`open|decided|dropped`), resolution（结论）, source(`ai|manual|default`), created_message_id, resolved_message_id, created_at, updated_at, resolved_at — UNIQUE (project_id, ref_no)
> stage=writing 的普通问题是"写到时再定"的细节。
> 构思必备 6 项在项目首次访问待办时补上（source=default，只能跳过不能删除）。

**agenda_events**：id, item_id, action(`created|decided|dropped|reopened|edited`), note, message_id, created_at — 每项的完整历史。

**proposals**：id, project_id, message_id, op(`add|update|delete|merge`), kind(`bible|chapter_final|chapter_edit|agenda|outline|node|edge|foreshadow|section_template|tag_dimension|tag|relation|state_field`), target_id, payload JSON, reason, status(`pending|accepted|rejected`), created_at, resolved_at
> M2 实现：`bible`（新增/修改/删除设定，按名称或关键词对齐已有条目；新增被接受后 target_id 指向新条目）和 `chapter_final`（定稿建议卡片，target_id = 章节）。M4 加 `chapter_edit`（对话修改正文：payload `{chapter_id, quote, replacement, note}` 或 `{chapter_id, rewrite, note}`，接受时按原文定位应用到当前版本，存为 revise 版本）。其他种类先保存展示，后续里程碑支持自动应用。

**chapter_comments**（M4 实现，迁移 010）：id, project_id, branch_id, chapter_id, quote（批注针对的原文，用来高亮和重定位）, text, resolved BOOL, resolution（处理结果）, created_at — 分出新线时复制。高亮用编辑器装饰显示，不写进正文。

> 下面的 comments 是更完整的远期设计（故事图批注、讨论回复），目前只实现了上面的正文批注。

**comments**：id, project_id, target_kind(`chapter|node|edge`), target_id, chapter_version_id（仅正文批注）, anchor JSON（正文：ProseMirror from/to + 引用文本用于重定位）, parent_comment_id（讨论回复）, text, resolved BOOL, created_at

## SillyTavern 字段映射
| ST 世界书 entry | bible_entries |
|---|---|
| `comment` | name（为空时取 key[0]） |
| `key` | keys |
| `keysecondary` | secondary_keys |
| `selectiveLogic` (0..3) | selective_logic |
| `content` | content |
| `constant` | constant |
| `order` | priority |
| `disable` | enabled = !disable |
| 其余（position, depth, probability, group…） | source_meta 原样保留 |

| ST 角色卡 (V2/V3 `data`) | bible_entries (type=character) |
|---|---|
| name | name, keys=[name] |
| description / personality / scenario | 原文存入 content；AI 拆分到对应 bible_sections（可确认） |
| 卡面 PNG 图片 | character_images（label=face） |
| first_mes, mes_example, tags, creator_notes | source_meta |
| character_book.entries | 额外导入为 lore 条目 |

## 多稿（schema 15）

`chapter_drafts`（id, chapter_id, no, name, request, tip_version_id, created_at）：同一章的不同写法。`chapter_versions.draft_id` 指明每个版本属于哪一稿。

- 整章写一次（AI 写作、导入、对话里放进来的整章、整章改写）是新的一稿；手改、局部修订、接着写都算在当前稿里。
- `tip_version_id` 是这一稿最后停在的版本；换用某一稿 = 以它的内容新建一个"恢复"版本，仍归在那一稿，可以撤销。
- 升级前的版本和旧备份没有 `draft_id`，第一次用到时由 `repo/drafts.ts` 的 `ensure` 归好。
