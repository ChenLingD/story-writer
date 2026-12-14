/**
 * 英文界面文案。key 是界面上的中文原文（见 i18n.ts）。
 * 新增中文文案后运行 npm run i18n:check，会列出缺少英文的条目。
 */
export const en: Record<string, string> = {
  // api.ts
  '请求失败 ({0})': 'Request failed ({0})',
  // components/ChapterDiff.tsx
  '…未改动': '…unchanged',
  '字…': 'chars…',
  '两个版本内容相同。': 'The two versions are identical.',
  字: 'chars',
  '删除线是旧版本，绿色是新版本': 'Strikethrough is the old version, green is the new one',
  // components/ui.tsx
  关闭: 'Close',
  // features/agenda/AgendaTab.tsx
  登记: 'Logged',
  定下: 'Decide',
  搁置: 'Shelve',
  重新打开: 'Reopen',
  修改: 'Edit',
  '加载中…': 'Loading…',
  '+ 添加问题': '+ Add question',
  '等你确认（': 'Awaiting your confirmation (',
  '）': ')',
  构思必备: 'Brainstorm essentials',
  构思必备进度: 'Brainstorm essentials progress',
  '✓ 构思必备项都定下来了，可以在左边点"▶ 整理成大纲"进入下一步。':
    '✓ All brainstorm essentials are settled. Click "▶ Build outline" on the left to move on.',
  '待定问题（': 'Open questions (',
  '已完成（': 'Done (',
  'AI 登记': 'Logged by AI',
  已跳过: 'Skipped',
  已搁置: 'Shelved',
  定下来: 'Settle',
  跳过: 'Skip',
  '删除这个问题（不留历史）。只是暂时不想讨论的话，用“搁置”。':
    'Delete this question (no history kept). If you just don\'t want to discuss it for now, use "Shelve".',
  删除: 'Delete',
  '修改结论，修改会记入历史。': 'Edit the decision. Edits are recorded in the history.',
  '这一项的登记、决定、修改记录。': 'History of logging, decisions and edits for this item.',
  历史: 'History',
  '结论是什么？一两句话就行，之后每次都会发给 AI。':
    "What's the decision? A sentence or two is enough; it will be sent to the AI every time from now on.",
  'Q{0} 的结论': 'Decision for Q{0}',
  保存结论: 'Save decision',
  取消: 'Cancel',
  '（来自对话）': '(from chat)',
  '：': ': ',
  '还没定的问题，例如：反派的动机是什么？': 'An open question, e.g. What does the villain want?',
  问题: 'Question',
  '补充说明（可选）': 'Notes (optional)',
  补充说明: 'Notes',
  添加: 'Add',
  // features/artifact/ArtifactPanel.tsx
  正文: 'Text',
  大纲: 'Outline',
  设定集: 'Bible',
  风格卡: 'Style',
  待办: 'To-do',
  时间线: 'Timeline',
  // features/artifact/BeatsPanel.tsx
  第: 'Ch. ',
  章节拍: ' beats',
  已确认: 'Confirmed',
  未确认: 'Not confirmed',
  未规划: 'Not planned',
  '节奏：': 'Pace: ',
  有未保存的修改: 'Unsaved changes',
  '当前节奏不要求节拍，可以直接在左边"更多操作"里选"写本章"。节拍仍然可以写，写作时会作为参考。':
    'The current pace doesn\'t require beats; you can pick "Write this chapter" under "More actions" on the left. You can still write beats — they will be used as a reference while writing.',
  '还没有节拍。可以让 AI 规划，也可以自己添加。':
    'No beats yet. Let the AI plan them, or add your own.',
  这个场景发生什么: 'What happens in this scene',
  '备注（可选）：氛围、视角、要埋的伏笔…':
    'Notes (optional): mood, point of view, foreshadowing to plant…',
  上移: 'Move up',
  下移: 'Move down',
  删除节拍: 'Delete beat',
  '+ 节拍': '+ Beat',
  '✨ 让 AI 规划': '✨ Let AI plan',
  保存: 'Save',
  取消确认: 'Unconfirm',
  确认节拍: 'Confirm beats',
  确认并重写本章: 'Confirm and rewrite chapter',
  确认并开始写作: 'Confirm and start writing',
  '本章已有正文。修改节拍不会自动改写正文；点"确认并重写本章"会生成新版本，旧版本可在历史中找回。':
    'This chapter already has text. Editing beats won\'t rewrite it automatically; "Confirm and rewrite chapter" creates a new version, and the old one stays in the history.',
  // features/artifact/ChapterEditor.tsx
  章节正文: 'Chapter text',
  '✨ 改写': '✨ Rewrite',
  '➕ 扩写': '➕ Expand',
  '➖ 精简': '➖ Condense',
  '🎨 换风格': '🎨 Restyle',
  '✏️ 自定义': '✏️ Custom',
  未保存: 'Unsaved',
  '保存中…': 'Saving…',
  已保存: 'Saved',
  '保存失败，继续编辑时会重试': 'Save failed; will retry as you keep editing',
  选中文字的操作: 'Actions for selected text',
  '💬 批注': '💬 Comment',
  '在这里直接写，或在左侧对话中让 AI 规划节拍并写作。':
    'Write here directly, or ask the AI in the chat on the left to plan beats and write.',
  // features/artifact/ChapterView.tsx
  '一致性检查发现 {0} 处可能对不上的地方，已作为批注标在正文里（黄色高亮）。可以逐条看，或者点"按批注修订"。':
    'The consistency check found {0} possible mismatches and marked them as comments in the text (yellow highlight). Review them one by one, or click "Revise by comments".',
  '一致性检查提出了 {0} 个疑点，但在正文里没找到对应的原文：{1}':
    "The consistency check raised {0} issues, but couldn't find the matching text: {1}",
  '；': '; ',
  '一致性检查没发现和设定、前文对不上的地方。':
    'The consistency check found nothing that contradicts the bible or earlier chapters.',
  这里会显示章节正文: 'Chapter text will appear here',
  '还没有章节。通常的顺序是：': 'No chapters yet. The usual order is:',
  '在左边和 AI 聊你的故事想法；': 'Talk through your story idea with the AI on the left;',
  '点"▶ 整理成大纲"，确认大纲卡片后会自动创建章节；':
    'Click "▶ Build outline"; once you confirm the outline card, chapters are created automatically;',
  '回到这里，一章一章规划节拍、写正文。':
    'Come back here and plan beats and write, one chapter at a time.',
  '也可以打开顶部的"📑 目录"，点"+ 新章节"手动添加。':
    'You can also open "📑 Chapters" at the top and click "+ New chapter" to add one by hand.',
  '已经有写好的草稿？点顶部"📦 导入 / 导出"→"导入草稿"，按章节标题自动切分。':
    'Already have a draft? Use "📦 Import / Export" → "Import draft" at the top; it is split by chapter headings automatically.',
  章: ':',
  未命名: 'Untitled',
  撤销: 'Undo',
  '撤销（Ctrl+Z）：{0}\n\n{1}': 'Undo (Ctrl+Z): {0}\n\n{1}',
  没有可撤销的修改: 'Nothing to undo',
  重做: 'Redo',
  '重做（Ctrl+Y）：{0}': 'Redo (Ctrl+Y): {0}',
  '没有可重做的（撤销之后才能重做）': 'Nothing to redo (redo is available after an undo)',
  节奏: 'Pace',
  '跟随项目（': 'Project default (',
  '🗺 在故事图中': '🗺 Show in story map',
  '检查中…': 'Checking…',
  '🔍 一致性': '🔍 Consistency',
  '（{0}）': '({0})',
  '🕘 历史': '🕘 History',
  取消定稿: 'Unfinalize',
  '本章还没有正文，写完后才能定稿。': 'This chapter has no text yet; write it before finalizing.',
  '定稿中，生成摘要…': 'Finalizing, generating summary…',
  '✔ 标记定稿': '✔ Mark as final',
  '逐节拍：已写': 'Beat by beat: written',
  个节拍: 'beats',
  '，下一个：{0}': ', next: {0}',
  '，全部写完了。可以修改，或者标记定稿。': ', all done. Edit it, or mark it as final.',
  '补充要求（可选）': 'Extra instructions (optional)',
  接写要求: 'Continuation instructions',
  '▶ 写第{0}个节拍': '▶ Write beat {0}',
  '🤝 AI 接一段': '🤝 AI continues',
  '↶ 撤回 AI 这一段': "↶ Undo AI's passage",
  // features/artifact/editing/CommentsPanel.tsx
  '已按批注修改：{0}': 'Revised per comment: {0}',
  '「': '“',
  '」': '”',
  手动标为已解决: 'Mark as resolved manually',
  '✓ 已解决': '✓ Resolved',
  批注: 'Comments',
  'AI 正在逐条处理…': 'AI is working through them…',
  '✨ 按批注修订（{0}）': '✨ Revise by comments ({0})',
  按批注修订的结果: 'Revisions from comments',
  全部接受: 'Accept all',
  完成: 'Done',
  收起: 'Collapse',
  '（批注已删除）': '(comment deleted)',
  '（不需要改正文）': '(no change to the text needed)',
  '已改，批注已解决': 'Changed; comment resolved',
  批注已解决: 'Comment resolved',
  接受修改: 'Accept change',
  标为已解决: 'Mark as resolved',
  不要: 'Reject',
  '正文里找不到这段原文了（可能已经改过）':
    "This passage can't be found in the text anymore (it may have been edited)",
  '还没有未解决的批注。在正文里选中文字，点浮出菜单里的"💬 批注"添加。':
    'No unresolved comments. Select text in the chapter and click "💬 Comment" in the pop-up menu to add one.',
  '已解决（': 'Resolved (',
  // features/artifact/editing/SelectionCard.tsx
  '✏️ 自定义修改': '✏️ Custom edit',
  '💬 添加批注': '💬 Add comment',
  '换成什么风格？比如：更冷峻克制 / 像老派武侠 / 口语化一点':
    'What style? e.g. colder and more restrained / old-school wuxia / more colloquial',
  '想怎么改？比如：让她的语气更犹豫，加一个看向窗外的动作':
    'How should it change? e.g. make her sound more hesitant, add a glance out the window',
  '写下你对这段的想法，比如：这里转折太突然 / 她此时应该还不知道钥匙的事':
    "Your thoughts on this passage, e.g. this turn is too abrupt / she shouldn't know about the key yet",
  '：{0}': ': {0}',
  批注内容: 'Comment',
  修改要求: 'Instructions',
  'AI 修改中…': 'AI is editing…',
  '让 AI 改': 'Ask AI',
  'AI 正在理解你的意思并修改…': 'The AI is working out what you mean and editing…',
  '正文里这段已经改过，找不到原来的文字了。可以复制新文字手动替换。':
    "This passage has already changed and the original text can't be found. Copy the new text and replace it by hand.",
  接受: 'Accept',
  '不参考这一版，重新改一次': 'Discard this version and try again',
  重来: 'Retry',
  '还不满意？说说哪里要再改': 'Still not right? Say what to change',
  再调整: 'Refine',
  再改: 'Revise again',
  // features/artifact/editing/UndoRedo.tsx
  刚才: 'just now',
  '{0} 分钟前': '{0} min ago',
  '{0} 小时前': '{0} h ago',
  '{0} 天前': '{0} d ago',
  '{0}（{1} · {2}）': '{0} ({1} · {2})',
  '{0}（{1}）': '{0} ({1})',
  '↶ 已撤销：': '↶ Undone: ',
  '↷ 已重做：': '↷ Redone: ',
  收起改动: 'Hide changes',
  看改动: 'Show changes',
  '↶ 再撤销一步': '↶ Undo one more',
  '↷ 重做': '↷ Redo',
  关闭提示: 'Dismiss',
  // features/artifact/OutlineEditor.tsx
  '还没有大纲。先在左边和 AI 聊聊你的想法，然后让 AI 整理；也可以直接在下面填写。':
    'No outline yet. Talk through your idea with the AI on the left and let it organize one, or fill it in below.',
  '▶ 让 AI 整理大纲': '▶ Let AI build the outline',
  一句话梗概: 'Logline',
  故事梗概: 'Synopsis',
  '主线 / 副线（每行一条）': 'Main plot / subplots (one per line)',
  章节列表: 'Chapter list',
  章节标题: 'Chapter title',
  本章内容: 'What happens in this chapter',
  '+ 章节': '+ Chapter',
  保存大纲: 'Save outline',
  '按下面的章节列表在左侧目录里创建章节；已存在的章节不会重复创建，只补上缺少的。':
    "Creates chapters in the list on the left from the chapter list below. Existing chapters aren't duplicated; only missing ones are added.",
  '按大纲创建 / 补全章节': 'Create / fill in chapters from outline',
  // features/artifact/SummaryPanel.tsx
  手动: 'Manual',
  '正文已修改，摘要未更新': 'Text changed; summary is out of date',
  本章摘要: 'Chapter summary',
  编辑摘要: 'Edit summary',
  '保存（之后不会被自动覆盖）': "Save (won't be overwritten automatically afterwards)",
  '✎ 修改': '✎ Edit',
  '重新生成会覆盖你手动修改的摘要，继续吗？':
    'Regenerating will overwrite your manual summary. Continue?',
  '生成中…': 'Generating…',
  '↻ 重新生成': '↻ Regenerate',
  // features/artifact/useFinalize.ts
  '已定稿，但摘要生成失败：{0}': 'Finalized, but summary generation failed: {0}',
  '故事图提取没成功：{0}': 'Story map extraction failed: {0}',
  'AI 从这一章找出了 {0} 个事件 / 伏笔、{1} 条关系，作为建议放在故事图上':
    "The AI found {0} events / foreshadowing and {1} relationships in this chapter; they're on the story map as suggestions",
  '人物跟踪没成功：{0}': 'Character tracking failed: {0}',
  '《{0}》更新了 {1} 个人物（{2} 条经历、{3} 项状态）':
    '"{0}" updated {1} characters ({2} experiences, {3} states)',
  '，另有 {0} 条建议等你确认': ', plus {0} suggestions awaiting your confirmation',
  '。⚠ 发现 {0} 处可能的前后矛盾：{1}': '. ⚠ Found {0} possible contradictions: {1}',
  '检查这次修改对后文的影响没成功：{0}':
    "Checking this edit's impact on later chapters failed: {0}",
  '这次修改没有改变故事事实，不影响后文':
    "This edit doesn't change any story facts; later chapters are unaffected",
  '这次修改改变了 {0} 处事实，后文有 {1} 处可能对不上':
    'This edit changes {0} facts; {1} places in later chapters may no longer fit',
  '这次修改改变了 {0} 处事实，后文没发现对不上的地方':
    'This edit changes {0} facts; nothing in later chapters conflicts',
  '已定稿。{0}。': 'Finalized. {0}.',
  '。': '. ',
  // features/artifact/VersionHistory.tsx
  版本历史: 'Version history',
  勾选版本可以对比: 'Tick versions to compare',
  版本列表: 'Version list',
  '对比 {0}': 'Compare {0}',
  当前: 'Current',
  恢复到这个版本: 'Restore this version',
  和当前对比: 'Compare with current',
  '还没有版本。': 'No versions yet.',
  '恢复会生成一个新版本，不会删除任何历史。标着 🌿 的是各条故事线正在用的版本。':
    'Restoring creates a new version and never deletes history. Versions marked 🌿 are in use by a storyline.',
  版本对比: 'Version comparison',
  '旧：': 'Old: ',
  '新：': 'New: ',
  当前版本: 'Current version',
  恢复旧的: 'Restore old',
  恢复新的: 'Restore new',
  关闭对比: 'Close comparison',
  '载入中…': 'Loading…',
  // features/bible/BibleTab.tsx
  新条目: 'New entry',
  '🔍 搜索名称、关键词、内容': '🔍 Search entries',
  按类型筛选: 'Filter by type',
  全部类型: 'All types',
  '+ 新建': '+ New',
  '⇪ 导入世界书/角色卡': '⇪ Import',
  '⇩ 导出': '⇩ Export',
  '☰ 分段模板': '☰ Section templates',
  设定条目: 'Bible entries',
  常驻: 'Constant',
  '还没有设定。可以新建、导入 SillyTavern 世界书或角色卡，或者在构思时让 AI 提议。':
    'No entries yet. Create one, import a SillyTavern world book or character card, or let the AI propose some while brainstorming.',
  没有匹配的条目: 'No matching entries',
  共: 'Total',
  条: 'entries',
  '，显示 {0} 条': ', showing {0}',
  '在左侧选择一个条目查看和编辑。写作时，常驻条目和关键词命中的条目会自动发给模型。':
    'Select an entry on the left to view and edit it. While writing, constant entries and entries whose keywords match are sent to the model automatically.',
  '，': ', ',
  名称: 'Name',
  类型: 'Type',
  '关键词（逗号分隔）': 'Keywords (comma-separated)',
  '次关键词（可选）': 'Secondary keywords (optional)',
  次关键词逻辑: 'Secondary keyword logic',
  启用: 'Enabled',
  优先级: 'Priority',
  '来源：': 'Source: ',
  '其他内容（不属于任何分段，写作时一起发送）':
    'Other content (not in any section; sent along when writing)',
  内容: 'Content',
  '分段之外的补充。导入的角色卡描述会先放在这里，可以让 AI 拆分到分段。':
    'Extra notes outside the sections. Descriptions from imported character cards land here first; the AI can split them into sections.',
  '备注（不发给模型）': 'Notes (not sent to the model)',
  放弃修改: 'Discard changes',
  '删除「{0}」？': 'Delete "{0}"?',
  // features/bible/ImportDialog.tsx
  '{0}：{1}': '{0}: {1}',
  '导入了 {0} 个人物。AI 按这个世界观建议了 {1} 个分类维度、{2} 个标签{3}，等你确认。':
    'Imported {0} characters. Based on this world, the AI suggests {1} category dimensions and {2} tags{3}, awaiting your confirmation.',
  '，还发现 {0} 对可能重复的人物': ', and found {0} pairs of possibly duplicate characters',
  '导入 SillyTavern 世界书 / 角色卡': 'Import SillyTavern world book / character card',
  选择文件: 'Choose files',
  '支持 ST 世界书 JSON、角色卡 PNG / JSON（V1/V2/V3，含内嵌世界书）。导入后的条目可以随意修改，不需要和原文件一致。':
    "Supports ST world book JSON and character cards as PNG / JSON (V1/V2/V3, including embedded world books). Imported entries can be edited freely and don't need to match the original file.",
  '✓ 已导入': '✓ Imported',
  个条目: 'entries',
  '这个世界可能需要特有的人物分段（例如"种族""境界"）。':
    'This world may need its own character sections (e.g. "Race", "Cultivation realm").',
  '✨ 让 AI 建议人物分段': '✨ Let AI suggest character sections',
  '{0}《{1}》{2} 条': '{0} "{1}" {2} entries',
  角色卡: 'Character card',
  世界书: 'World book',
  '。可以调整类型、取消不需要的条目；同名条目默认不勾选。':
    ". Adjust types and untick entries you don't need; entries whose name already exists are unticked by default.",
  全选: 'Select all',
  关键词: 'Keywords',
  '导入 {0}': 'Import {0}',
  已禁用: 'Disabled',
  同名已存在: 'Name already exists',
  '、': ', ',
  导入: 'Import',
  重新选择: 'Choose again',
  // features/bible/PortraitPanel.tsx
  头像: 'Face',
  全身: 'Full body',
  手部: 'Hands',
  脚部: 'Feet',
  服装: 'Outfit',
  发型: 'Hair',
  自定义: 'Custom',
  润色: 'Polish',
  更生动: 'More vivid',
  更简洁: 'More concise',
  更具体: 'More specific',
  '自定义…': 'Custom…',
  跟随模板: 'Follow template',
  总是注入: 'Always inject',
  提到关键词时: 'When keywords appear',
  不注入: 'Never inject',
  手写: 'Handwritten',
  'AI 描述': 'AI description',
  'AI 润色': 'AI polish',
  'AI 拆分': 'AI split',
  回退: 'Rollback',
  出错了: 'Something went wrong',
  描述: 'Describe',
  拆分: 'Split',
  '载入人物画像…': 'Loading character portrait…',
  没有可用的视觉模型: 'No vision model available',
  先上传参考照片: 'Upload a reference photo first',
  人物画像: 'Character portrait',
  '{0}\n\n现在不能用：{1}': '{0}\n\nUnavailable right now: {1}',
  'AI 描述中…': 'AI is describing…',
  '✨ AI 按照片描述': '✨ AI describes from photo',
  润色方式: 'Polish style',
  '例如：语气更冷一点': 'e.g. a colder tone',
  允许补充细节: 'Allow extra details',
  '分段都还是空的，先写一点或让 AI 描述':
    'All sections are still empty — write something first or let the AI describe',
  '润色中…': 'Polishing…',
  '✨ 润色全部分段': '✨ Polish all sections',
  '下方"其他内容"里还有没分段的文字（写作时作为「其他」一起发给 AI）。':
    'There\'s still unsectioned text under "Other content" below (sent to the AI as "Other" when writing).',
  '拆分中…': 'Splitting…',
  '✨ AI 拆分到分段': '✨ AI splits into sections',
  人物档案: 'Character profile',
  已隐藏: 'Hidden',
  个分段: 'sections',
  '↺ 恢复「': '↺ Restore "',
  '已填入 {0} 段': 'Filled {0} sections',
  '{0} 段的{1}结果等你确认（见下方对比）':
    '{1} results for {0} sections await your confirmation (see comparison below)',
  '{0}。（{1}）': '{0}. ({1})',
  '给这个人物加一个分段，例如：口头禅': 'Add a section to this character, e.g. Catchphrase',
  '+ 分段': '+ Section',
  '分段 {0}': 'Section {0}',
  分段名称: 'Section name',
  '未保存（离开输入框自动保存）': 'Unsaved (saves automatically when you leave the field)',
  '{0} 写作时注入': '{0} injected when writing',
  只为这一段按照片写描述: 'Describe only this section from the photos',
  '✨ 描述': '✨ Describe',
  '删除这个分段（只在这个人物里）': 'Delete this section (for this character only)',
  隐藏: 'Hide',
  '在这里写……': 'Write here…',
  '{0} 内容': '{0} content',
  的建议: ' suggestion',
  看改动对比: 'Show comparison',
  只看新版本: 'New version only',
  '删除线是原文，绿色是新内容': 'Strikethrough is the original, green is the new content',
  '{0} 建议（可修改）': '{0} suggestion (editable)',
  用改过的版本: 'Use the edited version',
  改一改再接受: 'Edit before accepting',
  回到这一版: 'Go back to this version',
  参考照片: 'Reference photos',
  '⇩ 导出角色卡 PNG': '⇩ Export character card PNG',
  '照片：{0}': 'Photo: {0}',
  '＋': '+',
  '上传中…': 'Uploading…',
  上传照片: 'Upload photo',
  选择参考照片: 'Choose reference photos',
  '有现实中的参考对象？上传几张照片（头像、全身、手部……），再点"AI 按照片描述"，AI 会按分段写出外貌等描述。':
    'Have a real-life reference? Upload a few photos (face, full body, hands…), then click "AI describes from photo" and the AI writes appearance and other descriptions section by section.',
  照片设置: 'Photo settings',
  用途: 'Use',
  说明: 'Note',
  '可选，例如：只参考手的形状': 'Optional, e.g. only use the hand shape',
  删除这张照片: 'Delete this photo',
  '无法生成 PNG': "Couldn't generate PNG",
  // features/bible/TemplateDialog.tsx
  分段模板: 'Section templates',
  条目类型: 'Entry type',
  '这类条目共用的分段。单个条目还可以自己加分段或隐藏某段。':
    'Sections shared by entries of this type. Individual entries can add their own sections or hide one.',
  '这一类条目还没有分段，写作时用整段内容。需要的话可以在下面添加。':
    'This entry type has no sections yet; the whole content is used when writing. Add some below if you need them.',
  模板分段: 'Template sections',
  '上移 {0}': 'Move {0} up',
  '下移 {0}': 'Move {0} down',
  '{0} 写什么': 'What goes in {0}',
  '提示：这一段写什么': 'Hint: what goes in this section',
  '关键词，逗号分隔，例如：手，手指': 'Keywords, comma-separated, e.g. hand, fingers',
  'AI 建议': 'AI suggestion',
  '从模板里删除。已经写的内容会保留，加回同名分段后还能看到。':
    'Remove from the template. Content already written is kept and reappears if you add a section with the same name back.',
  '新分段名称，例如：种族': 'New section name, e.g. Race',
  '+ 添加': '+ Add',
  'AI 思考中…': 'AI is thinking…',
  '✨ AI 建议本世界的分段': '✨ AI suggests sections for this world',
  'AI 觉得现在的分段已经够用了。': 'The AI thinks the current sections are enough.',
  'AI 建议的分段': 'Sections suggested by AI',
  '理由：': 'Reason: ',
  已加入: 'Added',
  加入: 'Add',
  保存模板: 'Save template',
  // features/chapters/ChapterList.tsx
  章节目录: 'Chapters',
  '还没有章节。整理出大纲后，可以按大纲一键创建。':
    'No chapters yet. Once you have an outline, you can create them from it in one click.',
  正在检查这次修改对后文的影响: 'Checking how this edit affects later chapters',
  有修改未检查: 'Edited, not checked',
  '这一章有 {0} 处和前文的修改对不上，在"时间线"里处理':
    'This chapter has {0} places that no longer fit an earlier edit; resolve them under "Timeline"',
  摘要过期: 'Summary out of date',
  写作中: 'Writing',
  删除章节: 'Delete chapter',
  '删除第 {0} 章《{1}》？': 'Delete chapter {0} "{1}"?',
  '+ 新章节': '+ New chapter',
  // features/characters/CategoryView.tsx
  'AI 建议，还没确认': 'AI suggestion, not yet confirmed',
  又称: 'Also known as ',
  '出场 {0} 章 · {1}起': 'Appears in {0} chapters · from {1}',
  还没有出场记录: 'No appearances yet',
  未分类: 'Uncategorized',
  分组: 'Group',
  分组维度: 'Grouping dimension',
  按: 'By ',
  '（建议）': '(suggested)',
  '筛选：': 'Filter: ',
  '没有符合条件的人物。试试清空搜索或筛选。':
    'No characters match. Try clearing the search or filters.',
  // features/characters/CharacterDetail.tsx
  待确认: 'Pending',
  确认: 'Confirm',
  '（{0}{1}）': '({0}{1})',
  ' – {0}结束': ' – ended {0}',
  ' 起': ' on',
  '在设定集中打开档案 →': 'Open profile in the bible →',
  关闭详情: 'Close details',
  别名: 'Aliases',
  '删除别名 {0}': 'Remove alias {0}',
  '+ 别名': '+ Alias',
  添加别名: 'Add alias',
  分类: 'Categories',
  '{0}取值': '{0} value',
  '（未分类）': '(uncategorized)',
  '删除标签 {0}': 'Remove tag {0}',
  '+ 自由标签': '+ Free tag',
  添加自由标签: 'Add free tag',
  当前状态: 'Current state',
  '（': '(',
  '起）': ' on)',
  收起历史: 'Hide history',
  '历史（{0}）': 'History ({0})',
  '+ 记一条状态': '+ Record a state',
  状态字段: 'State field',
  从哪一章起: 'From chapter',
  故事开始时: 'Start of story',
  起: ' on',
  '状态，比如：受了重伤': 'State, e.g. badly injured',
  状态值: 'State value',
  记下: 'Record',
  删除这条状态: 'Delete this state',
  关系: 'Relationships',
  删除这条关系: 'Delete this relationship',
  '还没有关系。': 'No relationships yet.',
  '+ 加一条关系': '+ Add relationship',
  关系对象: 'Related character',
  关系类型: 'Relationship type',
  '具体关系，如：表妹、带教': 'Specific relationship, e.g. cousin, mentor',
  具体关系: 'Specific relationship',
  '暗恋、效忠、上下级这类单向关系：从这个人指向对方':
    'For one-way relationships like a crush, loyalty, or reporting line: from this character to the other',
  单向: 'One-way',
  从哪一章开始: 'Starting chapter',
  故事开始前就有: 'Existed before the story starts',
  开始: 'Start',
  经历: 'Experiences',
  '还没有记录。章节定稿后，AI 会把这个人物在这一章的经历记在这里。':
    "Nothing recorded yet. When a chapter is finalized, the AI records this character's experiences in it here.",
  '重要程度 {0}': 'Importance {0}',
  '📄 看原文': '📄 View text',
  '🗺 故事图': '🗺 Story map',
  修改这条经历: 'Edit this experience',
  改: 'Edit',
  出场: 'Appearances',
  '{0}：提到 {1} 次': '{0}: mentioned {1} times',
  '还没有出场记录（章节定稿后统计）。': 'No appearances yet (counted once chapters are finalized).',
  // features/characters/CharactersPage.tsx
  表格: 'Table',
  'AI 建议了 {0} 个分类维度、{1} 个标签、{2} 个别名{3}{4}。在右侧确认。':
    'The AI suggested {0} category dimensions, {1} tags, {2} aliases{3}{4}. Confirm them on the right.',
  '、{0} 个状态字段': ', {0} state fields',
  'AI 没有新的分类建议。': 'The AI has no new category suggestions.',
  '更新了 {0} 个人物：{1} 条经历、{2} 项状态{3}{4}。':
    'Updated {0} characters: {1} experiences, {2} states{3}{4}.',
  '，{0} 条建议等你确认': ', {0} suggestions awaiting your confirmation',
  '。⚠ 发现 {0} 处可能的矛盾': '. ⚠ Found {0} possible contradictions',
  '← 返回写作': '← Back to writing',
  '《': '“',
  '》人物': '” characters',
  视图: 'View',
  '搜索人物…': 'Search characters…',
  搜索人物: 'Search characters',
  'AI 正在分类…': 'AI is categorizing…',
  '✨ AI 建议分类': '✨ AI suggests categories',
  'AI 正在读章节…': 'AI is reading chapters…',
  '🔄 跟踪 {0} 个定稿章节': '🔄 Track {0} finalized chapters',
  '⚙ 管理分类': '⚙ Manage categories',
  还没有人物: 'No characters yet',
  '人物来自设定集。你可以在设定集里新建人物、导入 SillyTavern 世界书 / 角色卡，或者在构思对话里让 AI 提议人物。':
    'Characters come from the bible. Create characters there, import a SillyTavern world book / character card, or let the AI propose characters while brainstorming.',
  '有了人物、章节定稿之后，这里会记下每个人的经历、状态和关系。':
    "Once you have characters and finalized chapters, each character's experiences, states and relationships are recorded here.",
  去设定集: 'Go to bible',
  待处理: 'To review',
  '还没有分类。点上方"✨ AI 建议分类"，AI 会按这个故事的世界观提出分类方式；也可以在"⚙ 管理分类"里自己建。':
    'No categories yet. Click "✨ AI suggests categories" above and the AI proposes ways to categorize based on this story\'s world; or create your own under "⚙ Manage categories".',
  '章节定稿后，AI 会自动记下这一章里人物的经历、状态和关系变化。点一张人物卡看详情。':
    "When a chapter is finalized, the AI records the characters' experiences, states and relationship changes in it. Click a character card for details.",
  // features/characters/Inbox.tsx
  '🆕 新人物 ·': '🆕 New character ·',
  新人物名字: 'New character name',
  新人物简介: 'New character summary',
  '别名：': 'Aliases: ',
  加入设定集: 'Add to bible',
  '没有待处理的建议。': 'Nothing to review.',
  '⚠ 可能的前后矛盾': '⚠ Possible contradictions',
  '（「': ' (“',
  '」）': '”)',
  '✨ AI 的分类建议': '✨ AI category suggestions',
  '新的状态字段：': 'New state fields: ',
  给人物打了: 'Tagged characters with',
  '个标签（卡片上带"?"的就是）。': 'tags (the ones marked "?" on cards).',
  全部不要: 'Reject all',
  '🔗 把「': '🔗 Merge “',
  '」合并进「': '” into “',
  合并: 'Merge',
  不是同一个人: 'Not the same person',
  关系变化建议: 'Suggested relationship changes',
  关系结束: 'Relationship ended',
  变为: 'becomes',
  '条经历、': 'experiences, ',
  '项状态等你确认（在人物详情里逐条看）。':
    'states awaiting your confirmation (review them in character details).',
  全部确认: 'Confirm all',
  '更新记录（': 'Update log (',
  '个人物，': 'characters, ',
  '条经历，': 'experiences, ',
  项状态: 'states',
  '，{0} 条关系建议': ', {0} relationship suggestions',
  '，{0} 个新人物': ', {0} new characters',
  '撤销这一批人物更新？这批记下的经历、状态和未处理的建议会删除。':
    'Undo this batch of character updates? The experiences, states and pending suggestions recorded in it will be deleted.',
  整批撤销: 'Undo whole batch',
  // features/characters/ManageDialog.tsx
  维度名称: 'Dimension name',
  删除这个维度和人物身上它的标签: 'Delete this dimension and its tags on characters',
  改颜色: 'Change color',
  '删除取值 {0}': 'Delete value {0}',
  '删除这个取值（人物身上的这个标签也会去掉）': 'Delete this value (characters lose this tag too)',
  '+ 取值': '+ Value',
  添加取值: 'Add value',
  管理分类和状态: 'Manage categories and states',
  分类维度: 'Category dimensions',
  '比如"阵营""种族""所属机构"。每个人物在每个维度上选一个取值。':
    'e.g. "Faction", "Race", "Organization". Each character picks one value per dimension.',
  '删除维度「{0}」？': 'Delete dimension "{0}"?',
  新维度名称: 'New dimension name',
  添加维度: 'Add dimension',
  逐章跟踪的状态: 'States tracked per chapter',
  '章节定稿后，AI 按这些字段记录人物状态的变化。':
    "After a chapter is finalized, the AI records changes to characters' states in these fields.",
  '启用（AI 建议）': 'Enable (AI suggestion)',
  '删除状态字段 {0}': 'Delete state field {0}',
  '名称，如：境界': 'Name, e.g. Cultivation level',
  状态字段名称: 'State field name',
  '说明（给 AI 看）': 'Description (for the AI)',
  状态字段说明: 'State field description',
  定稿后的自动记录: 'Automatic recording after finalizing',
  '经历先作为建议，等我确认': 'Treat experiences as suggestions until I confirm',
  '状态变化先作为建议，等我确认': 'Treat state changes as suggestions until I confirm',
  // features/characters/RelationView.tsx
  看到: 'As of',
  章节: 'Chapter',
  故事开始前: 'Before the story',
  '第{0}章': 'Ch. {0}',
  上色: 'Color',
  上色维度: 'Color dimension',
  聚焦: 'Focus',
  全部: 'All',
  '{0} 层': '{0} hops',
  '虚线 = AI 建议': 'Dashed = AI suggestion',
  '这一章为止还没有关系。拖动上方的章节滑块看看。':
    'No relationships up to this chapter. Drag the chapter slider above to look around.',
  '还没有人物关系。定稿章节后 AI 会建议关系，也可以在右侧人物详情里手动添加。':
    'No relationships yet. The AI suggests them once chapters are finalized, or add them by hand in character details on the right.',
  // features/characters/shared.ts
  亲属: 'Family',
  恋人: 'Romance',
  师徒: 'Mentor',
  朋友: 'Friends',
  同盟: 'Allies',
  敌对: 'Enemies',
  上下级: 'Hierarchy',
  其他: 'Other',
  开始前: 'Before start',
  其他线: 'Other storyline',
  '{0}《{1}》': '{0} “{1}”',
  // features/characters/TableView.tsx
  人物: 'Characters',
  '{0}起': 'from {0}',
  首次出场: 'First appearance',
  最近出场: 'Latest appearance',
  出场章数: 'Chapters appeared',
  点击排序: 'Click to sort',
  // features/chat/BlockCards.tsx
  节拍: 'Beats',
  设定提议: 'Bible proposal',
  正文修改: 'Text edits',
  'AI 返回的': "The AI's",
  '格式有误，没能显示成卡片。': "output is malformed and couldn't be shown as a card.",
  '重新解析后仍然不行，可以点下方的"重新生成"让 AI 再写一次。':
    'Still failing after re-parsing; click "Regenerate" below to have the AI write it again.',
  '可以先点"重新解析"（不重新调用 AI）；不行再点下方的"重新生成"。':
    'Try "Re-parse" first (no new AI call); if that fails, click "Regenerate" below.',
  '用最新的解析规则重新读取这条回复，不调用 AI、不花费 token。':
    "Re-read this reply with the latest parsing rules. Doesn't call the AI or spend tokens.",
  '解析中…': 'Parsing…',
  '↻ 重新解析': '↻ Re-parse',
  查看原始输出和错误: 'View raw output and error',
  大纲格式不符: 'Outline format mismatch',
  已应用大纲并创建章节: 'Outline applied and chapters created',
  已应用到大纲: 'Applied to outline',
  '📑 大纲': '📑 Outline',
  '输出可能被截断，请检查是否完整': "Output may have been cut off; check that it's complete",
  应用并创建章节: 'Apply and create chapters',
  只应用到大纲: 'Apply to outline only',
  节拍格式不符: 'Beats format mismatch',
  '🎬 第{0}章节拍': '🎬 Ch. {0} beats',
  '✓ 已放到正文上方，编辑后点"确认节拍"':
    '✓ Placed above the text; edit, then click "Confirm beats"',
  '采用这组节拍（可再编辑）': 'Use these beats (still editable)',
  // features/chat/ChatPanel.tsx
  '正在写入正文…': 'Writing into the text…',
  '字（右侧实时显示）': 'chars (shown live on the right)',
  去故事图看看: 'Open story map',
  去人物页看看: 'Open characters',
  去看冲突: 'View conflicts',
  '✓ 构思必备项都定下来了（': '✓ The brainstorm essentials are all settled (',
  '），可以点"▶ 整理成大纲"进入下一步；想继续聊也没问题。':
    '); click "▶ Build outline" to move on — or keep chatting if you like.',
  '和 AI 聊聊你的故事…（Enter 发送，Shift+Enter 换行）':
    'Talk about your story with the AI… (Enter to send, Shift+Enter for a new line)',
  '{0}\n输入框里的文字会作为补充要求。':
    '{0}\nText in the input box is sent as extra instructions.',
  停止生成: 'Stop generating',
  '■ 停止': '■ Stop',
  发送: 'Send',
  '聊构思 {0}/{1}': 'Brainstorm {0}/{1}',
  聊构思: 'Brainstorm',
  '{0}\n数字是构思必备项进度，点击查看待办。':
    '{0}\nThe number shows brainstorm essentials progress; click to see the to-do list.',
  定大纲: 'Outline',
  '逐章写 · 第{0}章': 'Write · Ch. {0}',
  逐章写: 'Write',
  写作进度: 'Writing progress',
  本章: 'this chapter',
  '这一章还没有正文。': 'This chapter has no text yet.',
  '📑 整理 / 更新大纲': '📑 Build / update outline',
  '🎬 规划{0}节拍': '🎬 Plan beats for {0}',
  '✍ 写{0}': '✍ Write {0}',
  '➕ 在{0}末尾续写': '➕ Continue at the end of {0}',
  '✏️ 按要求修改{0}': '✏️ Revise {0} as instructed',
  '更多操作 ▾': 'More actions ▾',
  '输入框里的文字会作为补充要求一起发送，也可以留空。':
    'Text in the input box is sent along as extra instructions; it can be left empty.',
  从这里开始: 'Start here',
  '在下面的输入框里聊聊你想写的故事——人物、世界、冲突，想到什么说什么。':
    'Talk about the story you want to write in the box below — characters, world, conflict, whatever comes to mind.',
  '聊得差不多了，点': "When you've talked enough, click",
  '▶ 整理成大纲': '▶ Build outline',
  '，AI 会把讨论整理成大纲和章节列表。':
    ' and the AI turns the discussion into an outline and chapter list.',
  '然后一章一章来：规划节拍 → 写正文 → 修改 → 定稿。':
    'Then go chapter by chapter: plan beats → write → revise → finalize.',
  '不确定某个按钮做什么？把鼠标停在上面就会显示说明。每一步都可以随时回头修改。':
    'Not sure what a button does? Hover over it for an explanation. You can go back and change any step at any time.',
  ' · 第{0}章': ' · Ch. {0}',
  '发送（新分支）': 'Send (new branch)',
  '✎ 编辑': '✎ Edit',
  ' · 已停止': ' · stopped',
  ' · 出错': ' · error',
  '✎ 已写入': '✎ Written to ',
  '· 约': '· about',
  查看正文: 'View text',
  '📝 登记了': '📝 Logged',
  '个待定问题：': 'open questions:',
  查看待办: 'View to-do',
  '📄 放进正文': '📄 Put into text',
  '📋 本次发送内容': '📋 What was sent',
  // features/chat/ContextDrawer.tsx
  本次发送内容: 'What was sent',
  合计约: 'Total about',
  'tokens（估算）': 'tokens (estimated)',
  已裁剪: 'Trimmed',
  '（空）': '(empty)',
  // features/chat/ProposalCards.tsx
  '应用了 {0} 处修改；{1} 处在正文里找不到原文（可能已经改过），没有应用。':
    "Applied {0} edits; {1} couldn't find the original text (it may have been changed) and were not applied.",
  '全部应用到正文（': 'Apply all to text (',
  '处）': ')',
  '✏️ 整章改写': '✏️ Rewrite whole chapter',
  '✏️ 修改正文': '✏️ Edit text',
  已应用到正文: 'Applied to text',
  查看: 'View',
  应用到正文: 'Apply to text',
  '正文里找不到这段原文了，可能已经改过':
    "This passage can't be found in the text anymore; it may have been changed",
  收起对比: 'Hide comparison',
  展开和现在正文的对比: 'Compare with the current text',
  已忽略: 'Ignored',
  '（未命名）': '(untitled)',
  '＋ 新设定': '+ New entry',
  '✎ 修改设定': '✎ Edit entry',
  '－ 删除设定': '− Delete entry',
  已删除: 'Deleted',
  已加入设定集: 'Added to bible',
  已更新设定: 'Entry updated',
  保存并接受: 'Save and accept',
  修改后接受: 'Edit then accept',
  忽略: 'Ignore',
  '关键词：': 'Keywords: ',
  '名称：': 'Name: ',
  '类型：': 'Type: ',
  '（无）': '(none)',
  与当前设定相同: 'Same as the current entry',
  这一章: 'this chapter',
  '✔ 定稿建议': '✔ Suggest finalizing',
  '已定稿，摘要已更新': 'Finalized; summary updated',
  '正在生成摘要…': 'Generating summary…',
  定稿并生成摘要: 'Finalize and summarize',
  暂不: 'Not now',
  '还没有定稿。定稿后会生成本章摘要，供后面的章节参考；之后仍可以继续修改。':
    'Not finalized yet. Finalizing generates a chapter summary for later chapters to reference; you can still edit afterwards.',
  前面的章节: 'an earlier chapter',
  '🔍 检查修改对后文的影响': "🔍 Check this edit's impact on later chapters",
  已检查: 'Checked',
  去时间线看结果: 'See results in timeline',
  '{0}的修改没有改变故事事实，不影响后文。':
    "The edit to {0} doesn't change any story facts; later chapters are unaffected.",
  '{0}的修改改变了 {1} 处事实，后文有 {2} 处可能对不上。':
    'The edit to {0} changes {1} facts; {2} places in later chapters may no longer fit.',
  '{0}的修改改变了 {1} 处事实，后文没发现对不上的地方。':
    'The edit to {0} changes {1} facts; nothing in later chapters conflicts.',
  'AI 正在检查…': 'AI is checking…',
  检查影响: 'Check impact',
  '改过，而后面已经写了别的章节。要检查这次修改和后面的内容有没有对不上的地方吗？':
    ' was edited, and later chapters have already been written. Check whether anything later no longer fits?',
  '✔ 可以定下：Q{0} {1}': '✔ Ready to settle: Q{0} {1}',
  '已定下，记入待办历史': 'Settled and recorded in to-do history',
  确认这个结论: 'Confirm this decision',
  '把这个问题标记为已决定，结论会在之后每次对话和写作时发给 AI。':
    'Mark this question as decided; the decision is sent to the AI in every chat and writing step from now on.',
  就这么定: 'Settle it',
  改一下再定: 'Edit then settle',
  '问题保持待定，之后可以继续讨论。': 'The question stays open for further discussion.',
  还没定: 'Not yet',
  '提议（{0}）': 'Proposal ({0})',
  '这类提议暂不支持自动应用，可以手动参考。':
    "This kind of proposal can't be applied automatically yet; use it as a reference.",
  // features/chat/ToChapterDialog.tsx
  '已放进「{0}」正文（{1} 字）。在右边检查、修改，满意后点"✔ 标记定稿"。':
    'Put into the text of "{0}" ({1} chars). Check and edit it on the right, then click "✔ Mark as final" when you\'re happy.',
  放进章节正文: 'Put into chapter text',
  '只放你在消息里选中的部分。': 'Only the part you selected in the message.',
  '已自动去掉开场白、夹在中间的【这一场的关键】之类的说明，以及结尾给你的备注。请检查一下，可以直接在框里改。':
    'Removed the opening remarks, notes like "[Key to this scene]" in between, and closing notes addressed to you. Please check; you can edit directly in the box.',
  '没找到明显的开场白或备注，下面是整条回复，请删掉不属于正文的部分。':
    "Didn't find obvious opening remarks or notes. Below is the whole reply; delete whatever isn't part of the story.",
  '加粗、标题符号已去掉。': 'Bold and heading marks were removed.',
  放进哪一章: 'Which chapter',
  '（已有 {0} 字）': '({0} chars already)',
  已有正文时: 'If the chapter has text',
  '替换（旧的留在历史里）': 'Replace (old text stays in history)',
  接在后面: 'Append',
  要放进正文的内容: 'Content to put into the text',
  约: 'About',
  放进正文: 'Put into text',
  // features/impact/ChapterHints.tsx
  '改过，还没检查对后面已写章节的影响。':
    " was edited; its impact on later written chapters hasn't been checked.",
  '🔍 检查影响': '🔍 Check impact',
  '⚠ 这一章有': '⚠ This chapter has',
  '处和前文的修改对不上。': 'places that no longer fit an earlier edit.',
  去处理: 'Resolve',
  '待圆事项（规划节拍、写这一章时 AI 会看到）':
    'Loose ends (the AI sees these when planning beats and writing this chapter)',
  '✓ 已圆回来': '✓ Tied up',
  // features/impact/TimelineTab.tsx
  硬冲突: 'Hard conflict',
  可能不一致: 'Possibly inconsistent',
  留意: 'Watch',
  未处理: 'Unresolved',
  已改后文: 'Later text revised',
  在后续圆回来: 'Tie up later',
  保留: 'Keep',
  已撤回修改: 'Edit reverted',
  '（已删除的章节）': '(deleted chapter)',
  '第{0}章《{1}》': 'Ch. {0} "{1}"',
  修改影响: 'Edit impact',
  '没有待检查的修改，也没有未处理的冲突。回头改了前面的章节后，这里会提示检查对后文的影响。':
    "No edits to check and no unresolved conflicts. When you go back and edit an earlier chapter, you'll be prompted here to check its impact on later chapters.",
  '改过，后面还有已写的章节，还没检查对后文的影响。':
    ' was edited and later chapters are already written; impact not checked yet.',
  '上次检查出错：': 'Last check failed: ',
  不用检查: 'No need to check',
  的修改: ' edit',
  '把{0}恢复到修改前的版本？（修改后的版本仍在历史里）':
    'Restore {0} to the version before the edit? (The edited version stays in history.)',
  'D ↶ 撤回这次修改': 'D ↶ Revert this edit',
  '已处理的冲突（': 'Resolved conflicts (',
  待圆事项: 'Loose ends',
  '没有待圆事项。处理冲突时选"在后续圆回来"，或者在下面手动添加。':
    'No loose ends. Choose "Tie up later" when resolving a conflict, or add one by hand below.',
  写: 'When writing',
  '{0}之后': 'after {0}',
  后续: 'later',
  '的章节时会提醒 AI': 'chapters, the AI will be reminded',
  '已经在后面的章节里交代了，不再提醒': 'Already explained in a later chapter; stop reminding',
  '手动添加：比如 后面要交代哥哥其实是假死':
    'Add by hand: e.g. later reveal that the brother faked his death',
  添加待圆事项: 'Add loose end',
  已圆回来: 'Tied up',
  件: 'items',
  跳到原文: 'Jump to text',
  'A 改后文': 'A Revise later text',
  'B 在后续圆回来': 'B Tie up later',
  'C 保留': 'C Keep',
  改成: 'Change to',
  应用到: 'Apply',
  怎么圆回来: 'How to tie it up',
  '采纳，记为待圆事项': 'Adopt as loose end',
  伏笔: 'Foreshadowing',
  '故事图里还没有伏笔。章节定稿后 AI 会提取，也可以在故事图里手动添加。':
    'No foreshadowing on the story map yet. The AI extracts it when chapters are finalized, or add it by hand on the story map.',
  埋在: 'Planted in',
  回收: 'Paid off',
  未回收: 'Not paid off',
  事件: 'Events',
  '故事图里还没有事件。': 'No events on the story map yet.',
  // features/impact/useImpact.ts
  '检查完了：这次修改没有改变故事事实（只是措辞、节奏上的调整），不影响后文。':
    "Check complete: this edit doesn't change any story facts (only wording or pacing), so later chapters are unaffected.",
  '检查完了：这次修改改变了 {0} 处事实，后文有 {1} 处可能对不上。':
    'Check complete: this edit changes {0} facts; {1} places in later chapters may no longer fit.',
  '检查完了：这次修改改变了 {0} 处事实，后文没发现对不上的地方。':
    'Check complete: this edit changes {0} facts; nothing in later chapters conflicts.',
  // features/io/DraftImportDialog.tsx
  自动识别: 'Auto-detect',
  '按"第X章 / 第X回 / 楔子"等标题': 'By headings like "Chapter X" / "第X章" / "Prologue"',
  '按 Markdown 标题（# / ##）': 'By Markdown headings (# / ##)',
  '自定义规则（正则表达式）': 'Custom rule (regular expression)',
  '不切分，整份作为一章': "Don't split; import as one chapter",
  序: 'Preface',
  '导入了 {0} 章。AI 读完草稿后在对话里写了它的理解，并整理了人物和设定，确认后会加进设定集。':
    "Imported {0} chapters. The AI read the draft, wrote its understanding in the chat, and organized characters and settings — they'll be added to the bible once you confirm.",
  '导入了 {0} 章，但 AI 整理人物和设定时出错：{1}。可以稍后在对话里让 AI 整理。':
    'Imported {0} chapters, but the AI hit an error organizing characters and settings: {1}. You can ask the AI to do it later in the chat.',
  '导入了 {0} 章。': 'Imported {0} chapters.',
  导入草稿: 'Import draft',
  从草稿新建项目: 'New project from draft',
  选择草稿文件: 'Choose draft file',
  书名: 'Title',
  切分规则: 'Split rule',
  '（识别为：{0}）': '(detected: {0})',
  '例如 ^===(.+)===$（括号里的作为标题）':
    'e.g. ^===(.+)===$ (the part in parentheses becomes the title)',
  自定义规则: 'Custom rule',
  第一个章节标题之前还有: 'Before the first chapter heading there are',
  '字（': 'chars (',
  '…），作为"序"单独导入': '…), imported separately as "Preface"',
  将导入: 'Will import',
  '章，共': 'chapters,',
  '（无标题）': '(no title)',
  '导入后让 AI 通读草稿，整理出人物和设定':
    'After importing, let the AI read the draft and organize characters and settings',
  '已导入章节。AI 正在通读草稿、整理人物和设定（长篇可能要一两分钟）…':
    'Chapters imported. The AI is reading the draft and organizing characters and settings (a long book may take a minute or two)…',
  '导入中…': 'Importing…',
  'AI 通读中…': 'AI is reading…',
  '导入 {0} 章': 'Import {0} chapters',
  // features/io/IoMenu.tsx
  '📄 导入草稿（TXT / MD）…': '📄 Import draft (TXT / MD)…',
  '⬇ 导出本章 · Markdown': '⬇ Export chapter · Markdown',
  '⬇ 导出本章 · TXT': '⬇ Export chapter · TXT',
  '⬇ 导出全书 · Markdown': '⬇ Export book · Markdown',
  '⬇ 导出全书 · TXT': '⬇ Export book · TXT',
  '🗄 备份整个项目（zip）': '🗄 Back up whole project (zip)',
  '📦 导入 / 导出': '📦 Import / Export',
  // features/projects/ProjectHome.tsx
  '已从备份恢复《{0}》。': 'Restored "{0}" from backup.',
  '⚙ 设置': '⚙ Settings',
  '恢复中…': 'Restoring…',
  '🗄 从备份恢复': '🗄 Restore from backup',
  选择备份文件: 'Choose backup file',
  '📄 从草稿新建': '📄 New from draft',
  '+ 新建项目': '+ New project',
  '还没有配置模型服务。': 'No model service configured yet.',
  '去设置里添加 DeepSeek 等模型': 'Add DeepSeek or another model in Settings',
  '还没有项目。点击右上角"新建项目"开始。':
    'No projects yet. Click "New project" in the top right to start.',
  '删除项目《{0}》？此操作不可撤销。': 'Delete project "{0}"? This can\'t be undone.',
  更新于: 'Updated',
  新建项目: 'New project',
  '例如：雨夜旧宅': 'e.g. The Old House in the Rain',
  '简介（可选）': 'Description (optional)',
  '默认写作节奏（每章也可单独切换）': 'Default writing pace (each chapter can switch on its own)',
  创建: 'Create',
  // features/settings/SettingsDialog.tsx
  模型服务: 'Model services',
  任务路由: 'Task routing',
  提示词模板: 'Prompt templates',
  当前项目: 'Current project',
  设置: 'Settings',
  'Ollama（本地）': 'Ollama (local)',
  'LM Studio（本地）': 'LM Studio (local)',
  '离线测试（Mock）': 'Offline test (Mock)',
  '支持所有 OpenAI 兼容接口。API key 只保存在本机，界面上只显示掩码。':
    'Works with any OpenAI-compatible API. The API key is stored only on this machine and shown masked in the UI.',
  未选模型: 'No model selected',
  未填写: 'Not set',
  编辑: 'Edit',
  '还没有模型服务。': 'No model services yet.',
  支持图片: 'Supports images',
  不支持图片: 'No image support',
  'OpenAI 兼容接口地址，例如 https://api.deepseek.com':
    'OpenAI-compatible endpoint, e.g. https://api.deepseek.com',
  '已保存（{0}），留空则不修改': 'Saved ({0}); leave empty to keep it',
  默认模型: 'Default model',
  'DeepSeek：deepseek-flash（支持图片输入）或 deepseek-v4-pro':
    'DeepSeek: deepseek-flash (accepts image input) or deepseek-v4-pro',
  获取模型列表: 'Fetch model list',
  获取到: 'Found',
  '个模型，可在输入框中选择': 'models; pick one in the input box',
  '温度 temperature（可选）': 'Temperature (optional)',
  '单次最大输出 max_tokens（可选）': 'Max output tokens per call (optional)',
  '默认 8192': 'Default 8192',
  '测试中…': 'Testing…',
  '✓ 连接成功（{0} ms）{1}': '✓ Connected ({0} ms){1}',
  ' · 支持图片输入': ' · accepts image input',
  ' · 不支持图片输入': ' · no image input',
  测试连接: 'Test connection',
  同时检测图片输入: 'Also test image input',
  返回: 'Back',
  '对话 / 构思': 'Chat / brainstorm',
  也是其他任务未单独设置时的默认: 'Also the default for tasks without their own setting',
  正文写作: 'Writing',
  建议用最强的模型: 'Use your strongest model',
  改写与修订: 'Rewriting and revision',
  '选中文字让 AI 改、按批注修订': 'Edit selected text with AI, revise by comments',
  章节摘要: 'Chapter summaries',
  '定稿时生成，建议用便宜的模型': 'Generated on finalize; a cheap model is fine',
  整理与提取: 'Organizing and extraction',
  '定稿后提取故事图事件、跟踪人物，导入草稿时整理人物设定':
    'Extract story map events and track characters after finalizing; organize characters and settings when importing drafts',
  一致性检查: 'Consistency check',
  '一致性检查、修改影响分析': 'Consistency checks and edit impact analysis',
  人物画像描述: 'Character portrait descriptions',
  '需要支持图片的模型，如 deepseek-flash': 'Needs a model with image support, e.g. deepseek-flash',
  '请先添加模型服务。': 'Add a model service first.',
  '为不同任务指定不同的模型。不设置时使用"对话"的模型；"对话"也没设置时使用第一个服务的默认模型。':
    'Use different models for different tasks. Tasks without a setting use the "Chat" model; if that isn\'t set either, the first service\'s default model is used.',
  默认: 'Default',
  跟随对话: 'Same as chat',
  模型名: 'Model name',
  '基础系统提示（所有任务共用）': 'Base system prompt (shared by all tasks)',
  构思: 'Brainstorm',
  '写作（规划写作）': 'Writing (planned)',
  '写作（快速）': 'Writing (quick)',
  '写作（自由续写）': 'Writing (freeform continuation)',
  '人物画像 · 按照片描述': 'Character portrait · describe from photos',
  '人物画像 · 润色': 'Character portrait · polish',
  '人物画像 · 拆分到分段': 'Character portrait · split into sections',
  '人物画像 · 建议分段': 'Character portrait · suggest sections',
  '故事图 · 从章节提取事件': 'Story map · extract events from chapter',
  '故事图 · 按批注修订': 'Story map · revise by comments',
  '人物 · 定稿后跟踪经历和状态': 'Characters · track experiences and states after finalizing',
  '人物 · 分类建议': 'Characters · category suggestions',
  '导入草稿 · 整理人物和设定': 'Import draft · organize characters and settings',
  '修改影响 · 找出改了什么、哪些章可能受影响':
    'Edit impact · find what changed and which chapters may be affected',
  '修改影响 · 在受影响的章节里定位冲突': 'Edit impact · locate conflicts in affected chapters',
  已修改: 'Modified',
  '可用变量：': 'Available variables: ',
  '书名、': 'book title, ',
  '章节序号、': 'chapter number, ',
  '章节标题。所有提示词完全由你决定。': 'chapter title. The prompts are entirely up to you.',
  恢复默认: 'Restore default',
  简介: 'Description',
  默认写作节奏: 'Default writing pace',
  '项目系统提示（可选）': 'Project system prompt (optional)',
  '会追加在基础系统提示之后，例如题材、受众、尺度、文风等要求。':
    'Appended after the base system prompt — e.g. genre, audience, content boundaries, style.',
  // features/storymap/DetailPanel.tsx
  标题: 'Title',
  简述: 'Summary',
  故事内时间: 'In-story time',
  时间顺序: 'Chronological order',
  剧情线: 'Plotline',
  重要程度: 'Importance',
  '这个节点已经不存在了。': 'This node no longer exists.',
  节点详情: 'Node details',
  连线详情: 'Edge details',
  连线: 'Edge',
  '（已删除）': '(deleted)',
  无: 'None',
  'AI 建议加入这个节点': 'The AI suggests adding this node',
  '。可以先改一改再加入。': '. You can edit it before adding.',
  '✓ 加入故事图': '✓ Add to story map',
  按批注修订的建议: 'Suggestions from comments',
  节点标题: 'Node title',
  次要: 'Minor',
  一般: 'Normal',
  关键: 'Key',
  所属章节: 'Chapter',
  未定章节: 'No chapter',
  '例如：十年前': 'e.g. ten years ago',
  顺序: 'Order',
  '例如：主线': 'e.g. Main plot',
  涉及人物: 'Characters involved',
  '↗ 跳到原文': '↗ Jump to text',
  '⑂ 从这里分出新故事线': '⑂ Branch a new storyline from here',
  '删除「{0}」？相关连线会一起删除。': 'Delete "{0}"? Its edges will be deleted too.',
  '原文定位：「': 'Source text: “',
  '」 → 「': '” → “',
  'AI 建议删除这条连线': 'The AI suggests deleting this edge',
  'AI 建议加上这条连线': 'The AI suggests adding this edge',
  '✓ 加上': '✓ Add',
  连线类型: 'Edge type',
  '说明（显示在线上）': 'Label (shown on the edge)',
  删除连线: 'Delete edge',
  已解决: 'Resolved',
  删除批注: 'Delete comment',
  '例如：这件事应该发生在十年前': 'e.g. this should happen ten years earlier',
  新批注: 'New comment',
  // features/storymap/layout.ts
  先后: 'Sequence',
  因果: 'Cause',
  '伏笔 → 回收': 'Setup → payoff',
  冲突: 'Conflict',
  '建议：{0}{1}': 'Suggestion: {0}{1}',
  建议删除: 'Suggested deletion',
  '第{0}章 {1}': 'Ch. {0} {1}',
  // features/storymap/Legend.tsx
  '❔ 图例': '❔ Legend',
  图例: 'Legend',
  收起图例: 'Hide legend',
  卡片: 'Cards',
  '事件（故事里发生的事）': 'Events (things that happen in the story)',
  '深色粗框：关键事件': 'Dark thick border: key event',
  '黄色虚线框：伏笔（埋下、待回收）':
    'Yellow dashed border: foreshadowing (planted, awaiting payoff)',
  '蓝色虚线框：AI 建议，点 ✓ 加入才算数':
    'Blue dashed border: AI suggestion — only counts once you click ✓ to add it',
  '拖过的位置已固定 / 有未解决的批注': 'Position pinned by dragging / has unresolved comments',
  '连线（箭头从前因指向后果）': 'Edges (arrows point from cause to effect)',
  'AI 建议的连线，点线可以加上 / 不要': 'Edges suggested by AI; click one to add / reject it',
  'AI 建议删除的连线': 'Edges the AI suggests deleting',
  对比故事线: 'Comparing storylines',
  新: 'New',
  这条线新增的: 'Added in this storyline',
  '改过的（显示之前的标题）': 'Changed (shows the previous title)',
  删: 'Del',
  '那条线有、这条线删掉的': 'In the other storyline but deleted in this one',
  // features/storymap/MapNodes.tsx
  '节点 {0}': 'Node {0}',
  位置已固定: 'Position pinned',
  未解决的批注: 'Unresolved comments',
  '之前：': 'Before: ',
  '有修改建议，点开查看': 'Has suggested changes; click to view',
  '✓ 加入': '✓ Add',
  '章节标题块：位置跟着章节顺序，不能拖动。拖动事件卡片可以调整位置，拖动空白处移动整张图。':
    "Chapter heading block: its position follows chapter order and can't be dragged. Drag event cards to reposition them; drag empty space to move the whole map.",
  '这一章改过，还没检查对后文的影响（在正文页的时间线里检查）':
    "This chapter was edited and its impact on later chapters hasn't been checked (check it in the Timeline tab of the writing page)",
  '有 {0} 处和前文的修改对不上（在正文页的时间线里处理）':
    '{0} places no longer fit an earlier edit (resolve them in the Timeline tab of the writing page)',
  个节点: 'nodes',
  '…还有': '…and',
  个: 'more',
  // features/storymap/StoryMapPage.tsx
  无人物: 'No characters',
  未分剧情线: 'No plotline',
  '从「{0}」分出': 'Branched from "{0}"',
  'AI 给出了 {0}建议（{1}），虚线的就是，确认后才会生效。':
    "The AI made suggestions: {0} ({1}). They're the dashed ones and only take effect once you confirm.",
  '{0} 个新节点': '{0} new nodes',
  '{0} 条连线': '{0} edges',
  '{0} 处修改': '{0} changes',
  '0 条': '0 items',
  新事件: 'New event',
  新故事线的名称: 'Name of the new storyline',
  主线: 'Main',
  '这一章在故事图上还没有节点。': 'This chapter has no nodes on the story map yet.',
  '》故事图': '” story map',
  横轴: 'X axis',
  叙述顺序: 'Narrative order',
  泳道: 'Swimlanes',
  '泳道：不分': 'Swimlanes: none',
  '泳道：按剧情线': 'Swimlanes: by plotline',
  '泳道：按人物': 'Swimlanes: by character',
  不对比: 'No comparison',
  '对比：': 'Compare: ',
  '🔍 搜索节点': '🔍 Search nodes',
  只看事件: 'Events only',
  只看伏笔: 'Foreshadowing only',
  按人物筛选: 'Filter by character',
  全部人物: 'All characters',
  '+ 事件': '+ Event',
  '🧹 自动整理': '🧹 Auto-arrange',
  适应窗口: 'Fit to window',
  'AI 提取中…': 'AI is extracting…',
  '✨ 从 {0} 个定稿章节提取事件': '✨ Extract events from {0} finalized chapters',
  'AI 修订中…': 'AI is revising…',
  '条 AI 建议': 'AI suggestions',
  全部加入: 'Add all',
  '处修改建议待确认（点节点 / 连线查看）':
    'suggested changes awaiting confirmation (click a node / edge to view)',
  '和「': 'Compared with “',
  '」相比：': '”: ',
  新增: 'Added',
  改变: 'Changed',
  小地图: 'Minimap',
  故事图还是空的: 'The story map is empty',
  '章节定稿时，AI 会提取关键事件和伏笔，作为建议出现在这里，你确认后才加入。':
    'When a chapter is finalized, the AI extracts key events and foreshadowing; they appear here as suggestions and are only added once you confirm.',
  '也可以点"+ 事件"或在空白处双击，手动添加；从节点右边的圆点拖到另一个节点就能连线。':
    'You can also click "+ Event" or double-click empty space to add one by hand; drag from the dot on a node\'s right edge to another node to connect them.',
  '已经有定稿的章节？点上方"✨ 从定稿章节提取事件"。':
    'Already have finalized chapters? Click "✨ Extract events from finalized chapters" above.',
  '已缩小：只显示章节，放大可以看到事件':
    'Zoomed out: showing chapters only; zoom in to see events',
  // features/style/StyleTab.tsx
  '写作和规划节拍时，这里的内容会作为【风格要求】发给模型。留空的项不发送。':
    "When writing and planning beats, this is sent to the model as [Style requirements]. Empty fields aren't sent.",
  文风: 'Style',
  人称视角: 'Point of view',
  '第三人称有限视角（林夏）': 'Third person limited (Lin Xia)',
  时态: 'Tense',
  过去时: 'Past tense',
  '场景转换干脆，对话推动情节': 'Crisp scene changes; dialogue drives the plot',
  '禁用词句（用顿号或逗号分隔）': 'Banned words and phrases (comma-separated)',
  '模型容易反复使用的词，例如：不禁、仿佛、嘴角勾起一抹':
    'Words the model tends to overuse, e.g. "couldn\'t help but", "as if", "a smile tugged at the corner of her lips"',
  其他要求: 'Other requirements',
  '参考范文（模型模仿语感，不照搬内容）':
    'Reference samples (the model imitates the feel, not the content)',
  '+ 添加范文': '+ Add sample',
  '参考范文{0}': 'Reference sample {0}',
  保存风格卡: 'Save style card',
  '✓ 已保存': '✓ Saved',
  // features/workspace/BranchMenu.tsx
  '{0} 的分支': '{0} branch',
  故事线: 'Storylines',
  '每条故事线有自己的正文、大纲、节拍和对话；设定集、风格卡、待办所有线共用。':
    'Each storyline has its own text, outline, beats and chat; the bible, style card and to-do list are shared by all storylines.',
  好: 'OK',
  '章 ·': 'chapters ·',
  ' · 从「{0}」{1}分出': ' · branched from "{0}" at {1}',
  '《{0}》处': '"{0}"',
  '改名 {0}': 'Rename {0}',
  改名: 'Rename',
  '删除 {0}': 'Delete {0}',
  '删除故事线「{0}」？只属于这条线的章节和对话会一起删除，其他线不受影响。':
    'Delete storyline "{0}"? Chapters and chats that belong only to this storyline are deleted too; other storylines are unaffected.',
  新故事线名称: 'New storyline name',
  '例如：{0}——林夏没回来': 'e.g. {0} — Lin Xia never came back',
  '会复制当前线的全部章节、大纲、节拍和对话，然后切换到新线。在新线上怎么改都不影响「':
    'Copies all chapters, the outline, beats and chat of the current storyline, then switches to the new one. Nothing you change there affects "',
  '」。': '".',
  分出并切换: 'Branch and switch',
  '＋ 从这里分出新故事线': '+ Branch a new storyline from here',
  // features/workspace/flow.ts
  整理成大纲: 'Build outline',
  '构思必备项都定下来了，可以整理成大纲了。\n{0}':
    'The brainstorm essentials are all settled; time to build the outline.\n{0}',
  按大纲创建章节: 'Create chapters from outline',
  更新大纲: 'Update outline',
  '开始第{0}章': 'Start chapter {0}',
  '第{0}章已定稿。切换到第{1}章《{2}》。': 'Chapter {0} is finalized. Switch to chapter {1} "{2}".',
  '写第{0}个节拍': 'Write beat {0}',
  '第{0}/{1}个节拍：{2}\n{3}': 'Beat {0}/{1}: {2}\n{3}',
  'AI 接一段': 'AI continues',
  '第{0}章定稿': 'Finalize chapter {0}',
  '确认第{0}章节拍': 'Confirm chapter {0} beats',
  '节拍已经有了，在右侧正文上方检查、修改后点"确认节拍"。':
    'The beats are ready. Check and edit them above the text on the right, then click "Confirm beats".',
  '规划第{0}章节拍': 'Plan chapter {0} beats',
  '写第{0}章': 'Write chapter {0}',
  // features/workspace/Workspace.tsx
  未配置模型: 'No model configured',
  收起章节目录: 'Collapse chapter list',
  展开章节目录: 'Expand chapter list',
  '📑 目录': '📑 Chapters',
  返回项目列表: 'Back to projects',
  '》': '”',
  显示: 'Show',
  对话: 'Chat',
  作品: 'Work',
  '👥 人物': '👥 Characters',
  '模型:': 'Model:',
  拖动调整对话和作品的宽度: 'Drag to resize chat and work panes',
  '拖动调整宽度，双击恢复默认': 'Drag to resize; double-click to reset',
  // help.ts
  '切换界面语言（刷新页面）。只翻译界面；对话、正文、设定这些你写的内容，以及发给 AI 的提示词都保持原样。':
    'Switch the interface language (reloads the page). Only the interface is translated; your chats, chapters, bible and other content, and the prompts sent to the AI, stay as they are.',
  '和 AI 自由聊你的故事想法：人物、世界、冲突、想要的感觉。\n聊到的人物和设定，AI 会提议加入设定集，由你决定要不要。':
    'Chat freely with the AI about your story idea: characters, world, conflict, the feel you want.\nThe AI proposes adding characters and settings that come up to the bible; you decide whether to accept.',
  '把聊过的内容整理成全书大纲：一句话梗概、故事梗概、主线、章节列表。\n大纲随时可以改，确认后按大纲创建章节。':
    "Turn what you've discussed into a book outline: logline, synopsis, main plot, chapter list.\nThe outline can be changed at any time; once confirmed, chapters are created from it.",
  '一章一章地写：先规划本章节拍（这章发生哪几件事），确认后 AI 按节拍写正文。\n写完可以手动修改，满意了就定稿。':
    "Write chapter by chapter: first plan this chapter's beats (what happens in it), then the AI writes the text from the confirmed beats.\nEdit by hand afterwards and finalize when you're happy.",
  '和 AI 聊天（Enter 发送，Shift+Enter 换行）。\n只是讨论，不会改动大纲或正文。':
    "Chat with the AI (Enter to send, Shift+Enter for a new line).\nJust discussion — it won't change the outline or text.",
  '直接让 AI 做某件具体的事。\n输入框里的文字会作为补充要求一起发送，也可以留空。':
    'Ask the AI to do something specific.\nText in the input box is sent along as extra instructions; it can be left empty.',
  '让 AI 根据目前的对话和作品简介，整理（或更新）全书大纲。\n结果以卡片显示，你确认后才会生效。':
    'Let the AI build (or update) the book outline from the chat so far and the project description.\nThe result is shown as a card and only takes effect once you confirm.',
  '让 AI 为当前章节规划 3–8 个节拍（这一章依次发生的场景）。\n结果放到正文上方，可以改完再确认。':
    "Let the AI plan 3–8 beats for the current chapter (the scenes that happen in order).\nThey're placed above the text; edit them before confirming.",
  '让 AI 按已确认的节拍写当前章节的正文，实时出现在右侧。\n已有正文时会生成新版本，旧版本可在"历史"里找回。':
    'Let the AI write the current chapter from the confirmed beats; it appears live on the right.\nIf the chapter already has text, a new version is created and the old one stays under "History".',
  '"规划写作"需要先确认本章节拍：先规划节拍，或在右侧正文上方编辑后点"确认节拍"。':
    '"Planned" writing needs this chapter\'s beats confirmed first: plan beats, or edit them above the text on the right and click "Confirm beats".',
  '需要先有章节：整理出大纲后按大纲创建，或在左侧目录里选一章。':
    'You need a chapter first: create chapters from the outline, or pick one in the chapter list on the left.',
  '按大纲里的章节列表创建章节，之后就可以逐章规划和写作。':
    "Create chapters from the outline's chapter list; then you can plan and write them one by one.",
  '这一章写完了：标记为定稿，并生成本章摘要。\n写后面章节时，AI 会通过摘要记住前情。':
    'This chapter is done: mark it as final and generate a summary.\nWhen writing later chapters, the AI remembers what happened through these summaries.',
  '当前章节的正文：节拍规划、正文编辑器、本章摘要。在左侧目录切换章节。':
    "The current chapter's text: beat planning, text editor, chapter summary. Switch chapters in the list on the left.",
  '全书大纲：梗概、主线和章节列表。可以直接编辑。':
    'The book outline: synopsis, main plot and chapter list. Edit it directly.',
  '设定集：人物、地点、势力、物品、世界规则……\n对话或写作中提到条目的关键词时，这个条目会自动发给 AI。':
    "The bible: characters, places, factions, items, world rules…\nWhen an entry's keywords come up in chat or writing, the entry is sent to the AI automatically.",
  '风格卡：文风、人称、时态、禁用词、参考范文。\n只在规划节拍和写正文时发给 AI。':
    'The style card: style, point of view, tense, banned words, reference samples.\nSent to the AI only when planning beats and writing.',
  '待办：还没定下来的问题，和等你确认的提议。\nAI 和你都可以登记问题；定下来的结论会一直发给 AI，不怕对话太长被忘掉。':
    'To-do: open questions, and proposals awaiting your confirmation.\nBoth the AI and you can log questions; settled decisions are always sent to the AI, so nothing gets forgotten in a long chat.',
  'AI 和你都可以登记"还没定的事"，一项一项定下来。定下来的结论每次都会发给 AI，对话再长也不会被忘掉；所有处理过的事都留有历史。':
    'Both the AI and you can log "things not decided yet" and settle them one by one. Settled decisions are sent to the AI every time, so they aren\'t forgotten however long the chat gets; everything handled keeps its history.',
  '手动登记一个还没想好的问题，之后和 AI 讨论时它会看到。':
    "Log a question you haven't figured out yet; the AI sees it when you discuss things later.",
  '所有等你点头的东西都汇总在这里：设定提议、定稿建议、AI 建议的结论。':
    'Everything waiting for your OK is collected here: bible proposals, finalize suggestions, decisions suggested by the AI.',
  '开始写大纲前最好先定下的几件事。都定下（或选择跳过）后，会提示你进入下一步。\n不想定的可以跳过，不会卡住你。':
    "Things best settled before writing the outline. Once all are settled (or skipped), you'll be prompted to move on.\nSkip anything you don't want to decide — it won't block you.",
  '目前没有其他待定问题。和 AI 聊构思时，它会把冒出来的新问题登记到这里。':
    'No other open questions right now. When you brainstorm with the AI, it logs new questions that come up here.',
  '写下结论并关闭这一项。结论会在之后每次对话和写作时发给 AI。':
    'Write down the decision and close this item. The decision is sent to the AI in every chat and writing step from now on.',
  '先不定这一项，不影响进入下一步；之后可以重新打开。':
    "Leave this undecided for now; it won't block the next step and can be reopened later.",
  '暂时不讨论这个问题，移到"已完成"；之后可以重新打开。':
    'Don\'t discuss this for now; move it to "Done". It can be reopened later.',
  '重新变成待定，AI 会再次看到这个问题。':
    'Make it open again; the AI will see the question again.',
  '在目录末尾添加一个空章节。按大纲创建章节通常更方便。':
    'Add an empty chapter at the end of the list. Creating chapters from the outline is usually easier.',
  双击章节名可以重命名: 'Double-click a chapter title to rename it',
  '这一章怎么写：\n· 规划写作：先确认节拍，再整章写（推荐）\n· 自由续写：不需要节拍，接着已有正文往下写\n· 快速：AI 自己规划节拍并直接写完':
    'How to write this chapter:\n· Planned: confirm beats first, then write the whole chapter (recommended)\n· Freeform: no beats needed; continue from the existing text\n· Quick: the AI plans beats itself and writes it all',
  '这一章的所有版本：每次 AI 写入、手动修改都会留下记录，可以对比和恢复。':
    'All versions of this chapter: every AI write and manual edit leaves a record you can compare and restore.',
  '标记本章写完，并生成本章摘要（200–400 字）。\n摘要会代替全文发给 AI，让长篇也记得前情。':
    'Mark this chapter as done and generate a summary (200–400 characters).\nThe summary is sent to the AI instead of the full text, so long books keep track of what happened.',
  '改回草稿状态。摘要保留，正文再改时会标记为"已过期"。':
    'Change back to draft. The summary is kept and is marked "out of date" when the text changes again.',
  '定稿后正文又改过，摘要已过期；下次定稿或写后续章节时会自动更新。':
    'The text changed after finalizing, so the summary is out of date; it updates automatically the next time you finalize or write a later chapter.',
  '节拍 = 这一章依次发生的几个场景或事件。\nAI 写正文时会严格按节拍推进，所以先在这里把方向定好。':
    'Beats = the scenes or events that happen in this chapter, in order.\nThe AI follows the beats strictly when writing, so set the direction here first.',
  '让 AI 根据大纲和前情为本章规划节拍，会替换当前未保存的内容。':
    'Let the AI plan beats for this chapter from the outline and what came before. Replaces current unsaved content.',
  '确认后，"规划写作"模式下才可以开始写作。':
    'Once confirmed, you can start writing in "Planned" mode.',
  '保存并确认节拍，然后马上让 AI 按节拍写本章。':
    'Save and confirm the beats, then have the AI write the chapter from them right away.',
  '把这条回复里的稿子放进一章的正文。会自动去掉开场白和给你的说明；先在消息里选中一段再点，就只放选中的部分。放进去后可以继续改，旧正文留在历史里。':
    "Put the draft in this reply into a chapter's text. Opening remarks and notes to you are removed automatically; select part of the message first to put in only that part. You can keep editing afterwards; the old text stays in history.",
  '让 AI 对同一条消息重新回答一次。旧回答不会丢，可以用 ◀ ▶ 切换。':
    "Have the AI answer the same message again. The old answer isn't lost; switch with ◀ ▶.",
  '修改这条消息并重新发送。原来的对话保留为另一个分支。':
    'Edit this message and resend it. The original conversation is kept as another branch.',
  '查看这次实际发给 AI 的全部内容：系统提示、大纲、设定、摘要、对话历史，以及各占多少 token。':
    'See everything actually sent to the AI this time: system prompt, outline, bible, summaries, chat history, and how many tokens each takes.',
  '同一位置的不同回答 / 不同分支，点箭头切换。':
    'Different answers / branches at the same spot; click the arrows to switch.',
  '当前对话使用的模型。在 设置 → 任务路由 里可以为不同任务指定不同模型。':
    'The model used for this chat. Assign different models to different tasks under Settings → Task routing.',
  '模型与 API key、任务路由、提示词模板': 'Models and API keys, task routing, prompt templates',
  '对话、节拍或正文里出现这些词时，这个条目会发给 AI。\n多个词用逗号分隔；支持 /正则/。':
    'When these words appear in chat, beats or text, this entry is sent to the AI.\nSeparate multiple words with commas; /regex/ is supported.',
  '可选的第二组关键词，和"逻辑"配合使用：\n例如主关键词命中、且同时含有次关键词时才发送。':
    'An optional second set of keywords used together with "Logic":\ne.g. send only when a primary keyword matches and a secondary keyword also appears.',
  '主关键词命中后，次关键词怎么判断：\n且含任一 / 且含全部 / 且都不含 / 且不全含。没有次关键词时忽略。':
    'How to evaluate secondary keywords once a primary keyword matches:\nand any / and all / and none / and not all. Ignored when there are no secondary keywords.',
  '常驻：不管有没有提到，每次都发给 AI。\n适合世界观总规则、主角等核心设定；不宜太多，会占用上下文。':
    "Constant: sent to the AI every time, whether mentioned or not.\nGood for core settings such as overall world rules or the protagonist; don't overdo it, as it takes up context.",
  '数字越大越优先。设定太多超出预算时，优先级低的先被省略。':
    'Higher numbers take priority. When there are too many entries for the budget, lower-priority ones are dropped first.',
  '关闭后这个条目不会发给 AI，但仍然保留。':
    "When off, this entry isn't sent to the AI but is still kept.",
  '导入 SillyTavern 的世界书（JSON）或角色卡（PNG / JSON）。导入前可以预览和挑选。':
    'Import a SillyTavern world book (JSON) or character card (PNG / JSON). Preview and pick entries before importing.',
  '导出为 SillyTavern 世界书 JSON，可以在 SillyTavern 里直接导入。':
    'Export as a SillyTavern world book JSON that can be imported directly into SillyTavern.',
  '在这一章已有正文的末尾接着写。输入框里的文字会作为要求（比如"写到她打开阁楼门为止"）。不受写作节奏限制。':
    'Continue writing at the end of this chapter\'s existing text. Text in the input box is used as instructions (e.g. "stop when she opens the attic door"). Not limited by the writing pace.',
  'AI 按你在输入框里写的要求修改这一章（比如"把第二段改成第一人称""结尾太拖了，精简一下"）。改动以卡片列出，确认后才改正文。\n直接在对话里说这类话也会自动按修改处理。':
    'The AI revises this chapter per the instructions in the input box (e.g. "switch the second paragraph to first person", "the ending drags — tighten it"). Changes are listed as cards and only applied to the text once you confirm.\nSaying this kind of thing directly in the chat is also treated as a revision.',
  '逐节拍：只写这一个节拍，接在已有正文后面。不满意可以点正文下方的"撤回这一段"重写。':
    'Beat by beat: write only this beat, appended to the existing text. If you don\'t like it, click "Undo this passage" below the text and rewrite.',
  '共写接龙：AI 接着你写的内容写一段。输入框里的文字会作为要求。':
    'Co-write: the AI writes a passage continuing from yours. Text in the input box is used as instructions.',
  '把这处修改写进正文，存成一个新版本（在"🕘 历史"里能看到、能恢复）。':
    'Write this change into the text as a new version (visible and restorable under "🕘 History").',
  '把这条回复里还没处理的修改一次全部写进正文，合成一个版本。':
    'Write all unhandled changes in this reply into the text at once, as one version.',
  '意思不变，换一种更好的写法。': 'Same meaning, better wording.',
  '补充细节、动作、感官和心理，让这段更饱满。':
    'Add detail, action, senses and inner thoughts to fill out the passage.',
  '删去重复和拖沓，保留关键信息和情绪。':
    'Cut repetition and drag; keep the key information and emotion.',
  '换一种风格写这段（比如"更冷峻""像民国小说"）。':
    'Rewrite this passage in another style (e.g. "colder", "like a period novel").',
  '写下你想怎么改这段。': 'Write how you want this passage changed.',
  '给选中的文字加一条批注，之后可以让 AI 按批注一起修订。':
    'Add a comment to the selected text; later you can have the AI revise by all comments at once.',
  '告诉 AI 哪里还不满意，它会在这一版的基础上再改。':
    "Tell the AI what's still not right; it revises on top of this version.",
  '这一章的批注。选中正文里的文字，点气泡菜单里的"💬 批注"添加。':
    'Comments on this chapter. Select text and click "💬 Comment" in the bubble menu to add one.',
  'AI 逐条理解未解决的批注并给出修改，你逐条确认；确认后正文更新、批注标为已解决。只是提问的批注，AI 会直接回答。':
    'The AI works through unresolved comments one by one and proposes edits for you to confirm; once confirmed, the text updates and the comment is resolved. For comments that are just questions, the AI answers directly.',
  '撤回 AI 刚接写的这一段，回到接写之前（逐节拍写作会退回一个节拍）。之后可以重新写。':
    'Undo the passage the AI just wrote and go back to before it (beat-by-beat writing goes back one beat). You can write it again afterwards.',
  '修改影响、冲突、待圆事项、伏笔和事件集中在这里。回头改了前面的章节后，在这里检查对后文的影响。':
    'Edit impact, conflicts, loose ends, foreshadowing and events all live here. After going back to edit an earlier chapter, check its impact on later chapters here.',
  '改了前面的章节、而后面已经写了别的章节时，会记一条"有修改未检查"。同一章检查前改多少次都算一次。重新定稿、手动点"检查影响"、或在对话里说"改好了"后确认卡片，AI 才会分析：先找出改了哪些事实，再只读可能受影响的章节，定位对不上的地方。冲突只是提示，不会自动改正文。':
    'When you edit an earlier chapter and later chapters are already written, an "Edited, not checked" record is created. Any number of edits to the same chapter before checking count as one. The AI analyzes only when you re-finalize, click "Check impact", or confirm the card after saying "done editing" in the chat: it first finds which facts changed, then reads only the chapters that may be affected to locate what no longer fits. Conflicts are just hints; the text is never changed automatically.',
  'AI 对比修改前后，找出改变了哪些故事事实，再到后面的章节里找对不上的地方。只改措辞、节奏的修改不会报冲突。':
    "The AI compares before and after to find which story facts changed, then looks for what no longer fits in later chapters. Edits that only change wording or pacing don't report conflicts.",
  '有修改未检查：这一章改过，而后面还有已写的章节。重新定稿、或者到"时间线"里点"检查影响"，AI 会检查对后文的影响。':
    'Edited, not checked: this chapter was edited and later chapters are already written. Re-finalize, or click "Check impact" under "Timeline", and the AI checks the impact on later chapters.',
  '这次修改不影响后文（比如只是润色），不需要检查。':
    "This edit doesn't affect later chapters (e.g. just polishing); no check needed.",
  '把这一章恢复到修改前的版本，这次修改带来的冲突都会关闭。修改后的版本仍然留在历史里，以后还能恢复。':
    'Restore this chapter to the version before the edit; all conflicts caused by this edit are closed. The edited version stays in history and can be restored later.',
  '前面的章节改过，可能和后面已经写好的内容对不上。检查一下会更放心，也可以不理会。':
    "An earlier chapter was edited and may no longer fit what's already written later. Checking gives peace of mind, but you can also ignore it.",
  'A 改后文：把后面这段原文换成和新内容一致的写法。可以先在框里改，看过对比再应用；应用后成为那一章的新版本。':
    'A Revise later text: replace this passage in the later chapter with wording consistent with the new content. Edit it in the box first and review the comparison before applying; it becomes a new version of that chapter.',
  'B 在后续圆回来：不改已经写好的这段，而是在后面的章节里交代清楚。采纳后记为"待圆事项"，之后规划节拍和写作时会提醒 AI，处理完再标记。':
    'B Tie up later: don\'t change this passage; explain it in a later chapter instead. Once adopted it\'s recorded as a "loose end", and the AI is reminded when planning beats and writing later; mark it when done.',
  'C 保留：这是有意为之或者无关紧要，标记为已知差异，以后不再提示。':
    "C Keep: it's intentional or doesn't matter. Mark it as a known difference and stop flagging it.",
  '前文改过后，决定在后面的章节里交代的事。规划节拍、写作、修订后面的章节时，AI 会看到这些事项并找合适的地方圆回来；圆好后点"✓ 已圆回来"。':
    'Things to explain in later chapters after an earlier chapter changed. When planning beats, writing or revising later chapters, the AI sees these items and finds a good place to tie them up; click "✓ Tied up" when done.',
  '故事图里的伏笔。有"伏笔→回收"连线的算已回收。点伏笔跳到原文。':
    'Foreshadowing on the story map. Items with a "setup → payoff" edge count as paid off. Click one to jump to the text.',
  '故事图里的事件，按章节顺序排列。点事件跳到原文。':
    'Events on the story map, in chapter order. Click one to jump to the text.',
  'AI 对照设定集、人物到上一章为止的状态和前文摘要，检查这一章有没有事实上对不上的地方（名字、外貌、生死、关系、时间、谁知道什么）。发现的问题会作为批注标在正文里，可以直接"按批注修订"。':
    'The AI checks this chapter against the bible, characters\' states as of the previous chapter, and earlier summaries for factual mismatches (names, appearance, who\'s alive, relationships, time, who knows what). Issues are marked as comments in the text, ready for "Revise by comments".',
  '前面的章节改过，确认后 AI 检查这次修改对后面已写章节的影响。':
    "An earlier chapter was edited; once you confirm, the AI checks the edit's impact on later written chapters.",
  '导入已有的草稿；把正文导出成 Markdown / TXT；把整个项目备份成一个 zip 文件。':
    'Import an existing draft; export the text as Markdown / TXT; back up the whole project as a zip file.',
  '选一个 TXT 或 Markdown 文件，按章节标题切成多章，追加到目录末尾（不会覆盖已有章节）。切分结果可以先预览，不对就换规则。GBK 编码的 TXT 也能读。':
    "Pick a TXT or Markdown file; it is split into chapters by headings and appended to the end of the list (existing chapters aren't overwritten). Preview the split first and change the rule if it's wrong. GBK-encoded TXT files work too.",
  '自动识别：有两个以上"第X章 / 第X回 / 楔子 / 尾声"这类标题就按它切，否则按 Markdown 的 # / ## 标题切，都没有就整份作为一章。\n自定义规则用正则表达式匹配标题行，括号里匹配到的部分作为章节名。':
    'Auto-detect: if there are two or more headings like "第X章 / 第X回 / 楔子 / 尾声" it splits on those; otherwise on Markdown # / ## headings; if neither, the whole file is one chapter.\nA custom rule matches heading lines with a regular expression; the part captured in parentheses becomes the chapter title.',
  'AI 读完草稿后，会在对话里先说它对故事、人物、文风和进度的理解，再把人物、地点、势力等整理成设定提议卡片，你确认后才写进设定集。草稿很长时每章只读开头部分。':
    "After reading the draft, the AI first describes in the chat its understanding of the story, characters, style and progress, then organizes characters, places, factions and so on into proposal cards; they're written to the bible only once you confirm. For very long drafts only the start of each chapter is read.",
  '用已经写好的草稿新建一个项目：书名默认是文件名，章节按标题切分。':
    'Create a project from an existing draft: the title defaults to the file name and chapters are split by headings.',
  '把当前这一章的正文下载成文件（当前故事线的最新版本）。':
    "Download this chapter's text as a file (latest version on the current storyline).",
  '把全书正文按章节顺序下载成一个文件（当前故事线）。TXT 段首缩进两格，适合放进阅读器。':
    "Download the whole book's text as one file in chapter order (current storyline). TXT paragraphs are indented, suitable for e-readers.",
  '把整个项目打包成一个 zip：所有章节和历史版本、故事线、对话、设定集、人物、故事图、批注、参考图片。不包含模型的 API key。可以在项目列表"从备份恢复"。':
    'Package the whole project as a zip: all chapters and their history, storylines, chats, bible, characters, story map, comments and reference images. Model API keys are not included. Restore it with "Restore from backup" on the project list.',
  '选一个之前导出的项目备份（zip），恢复成一个新项目。不会覆盖现有项目；同名时自动加后缀。':
    'Pick a previously exported project backup (zip) and restore it as a new project. Existing projects are never overwritten; a suffix is added if the name is taken.',
  '撤销上一步修改（Ctrl+Z）：AI 写作、AI 修订、按批注修订、手动编辑都算一步。撤销后还能重做，撤销后又改了正文就不能重做了。':
    "Undo the last change (Ctrl+Z): AI writing, AI revisions, comment-based revisions and manual edits each count as one step. You can redo after undoing, but not if you've edited the text since.",
  '重做刚撤销的那一步（Ctrl+Y 或 Ctrl+Shift+Z）。':
    'Redo the step just undone (Ctrl+Y or Ctrl+Shift+Z).',
  '对比这一步前后的正文：删除线是撤销前，绿色是撤销后。':
    'Compare the text before and after this step: strikethrough is before the undo, green is after.',
  '写下一个节拍，接在已有正文后面。输入框里的文字会作为补充要求。':
    'Write the next beat, appended to the existing text. Text in the input box is sent as extra instructions.',
  'AI 接着你写的内容写一段。可以先在下面写一句要求。':
    'The AI writes a passage continuing from yours. You can write an instruction below first.',
  '故事线：想试另一种写法（比如"林夏没回来"）时，分出一条新线去改，原来的线不受影响，可以随时切回来。':
    'Storylines: when you want to try another direction (e.g. "Lin Xia never came back"), branch a new storyline to change things there. The original storyline is unaffected and you can switch back at any time.',
  '复制当前线的全部章节、大纲、节拍和对话，生成一条新线并切换过去。':
    'Copy all chapters, the outline, beats and chat of the current storyline into a new storyline and switch to it.',
  '勾选两个版本对比差异；只勾一个时和当前版本对比。':
    "Tick two versions to compare them; with only one ticked, it's compared with the current version.",
  '故事图：把整本书的事件、伏笔和它们之间的因果画成一张图，看结构、找漏洞、规划后面的章节。':
    "Story map: the book's events, foreshadowing and the cause and effect between them drawn as a map — to see the structure, find holes and plan later chapters.",
  '在故事图上找到这一章（选中了文字的话，找对应的事件）。':
    'Find this chapter on the story map (if text is selected, find the matching event).',
  '叙述顺序：按章节从左到右排，就是读者读到的顺序。\n故事内时间：按事情实际发生的先后排，适合倒叙、插叙多的故事。\n两种视图的位置分别保存。':
    'Narrative order: chapters left to right, the order readers see.\nIn-story time: in the order things actually happen; good for stories with many flashbacks.\nPositions are saved separately for each view.',
  '泳道：把节点按剧情线或人物分成一行一行，方便看每条线的走向。':
    'Swimlanes: split nodes into rows by plotline or character, to follow each thread.',
  '和另一条故事线对比：新增的标绿，改过的标黄，那边有而这边删掉的显示为灰色。':
    'Compare with another storyline: additions in green, changes in yellow, things deleted here but present there in gray.',
  '手动加一个事件。也可以在空白处双击，在那个位置加。':
    'Add an event by hand. You can also double-click empty space to add one there.',
  '自动整理：忘掉你拖过的位置，按章节从左到右重新排好——每集的事件排成一行，伏笔放在引出它的事件下面。只影响当前视图。':
    "Auto-arrange: forget positions you dragged and re-lay out chapters left to right — each chapter's events in a row, foreshadowing below the event that introduces it. Affects the current view only.",
  '让 AI 读已定稿但还没提取过的章节，找出关键事件、伏笔和它们的关系。结果是建议，你确认后才加入。':
    "Let the AI read finalized chapters that haven't been extracted yet and find key events, foreshadowing and their relationships. The results are suggestions, added only once you confirm.",
  'AI 读你在节点、连线上写的批注，理解你想怎么改，给出修改建议（改节点、加/删连线）。都要你确认。':
    'The AI reads the comments you wrote on nodes and edges, works out what you want changed, and suggests edits (change nodes, add / delete edges). All need your confirmation.',
  '这件事在故事里发生的时间，用你自己的说法，比如"十年前""第二天傍晚"。':
    'When this happens in the story, in your own words, e.g. "ten years ago", "the next evening".',
  '故事内时间的排序数字，越小越早。"故事内时间"视图按它排列。':
    'A number for ordering by in-story time; smaller is earlier. The "In-story time" view is sorted by it.',
  '这个事件属于哪条剧情线，比如"主线""感情线""哥哥的秘密"。泳道按它分行。':
    'Which plotline this event belongs to, e.g. "Main", "Romance", "The brother\'s secret". Swimlanes are split by it.',
  '打开这一章，并选中这件事对应的原文。':
    'Open this chapter and select the text matching this event.',
  '从这件事所在的章节分出一条新故事线，去试另一种走向。':
    "Branch a new storyline from this event's chapter to try another direction.",
  '先后：只是时间上接着发生。\n因果：前一件导致了后一件。\n伏笔 → 回收：前面埋下，后面揭开。\n冲突：两件事互相矛盾或对立。':
    'Sequence: simply happens afterwards.\nCause: the first leads to the second.\nSetup → payoff: planted earlier, revealed later.\nConflict: the two events contradict or oppose each other.',
  '写下你对这个节点/连线的想法，比如"这件事应该发生在十年前"。然后点上方"按批注修订"，AI 会给出修改建议。':
    'Write your thoughts on this node / edge, e.g. "this should happen ten years earlier". Then click "Revise by comments" above and the AI suggests changes.',
  '人物：所有人物的分类、关系和经历。每章定稿后，AI 会记下人物经历了什么、现在什么状态，写下一章时自动带上，避免前后矛盾。':
    'Characters: categories, relationships and experiences of every character. After each chapter is finalized, the AI records what characters went through and their current state, and brings it along when writing the next chapter to avoid contradictions.',
  '分类：按你选的维度把人物分组成卡片墙。\n关系：人物关系网，可以拖动章节滑块看关系怎么变。\n表格：一行一个人，看当前状态和出场情况，可以排序。':
    'Categories: group characters into a card wall by the dimension you choose.\nRelationships: a relationship web; drag the chapter slider to see how relationships change.\nTable: one row per character with current state and appearances; sortable.',
  '按名字、别名、标签或简介搜索人物。': 'Search characters by name, alias, tag or description.',
  'AI 读设定集和故事简介，按这个世界本身的区分（比如阵营、种族、所属机构）提出分类维度，给每个人物打标签、补别名，还会指出疑似重复的人物。都是建议，你确认后才生效。':
    "The AI reads the bible and story description and proposes category dimensions based on this world's own divisions (e.g. faction, race, organization), tags each character, fills in aliases, and points out possible duplicates. All are suggestions until you confirm.",
  '让 AI 读已定稿但还没跟踪过人物的章节，记下人物的经历、状态变化和关系变化。平时定稿时会自动做，这里用来补做或重做。':
    "Let the AI read finalized chapters whose characters haven't been tracked yet and record experiences, state changes and relationship changes. This normally happens automatically on finalize; use this to catch up or redo.",
  '管理分类维度（名字、取值、颜色）和要逐章跟踪的人物状态字段。':
    'Manage category dimensions (names, values, colors) and the character state fields tracked per chapter.',
  '定稿后 AI 记下的经历和状态，默认直接生效（可以随时改或整批撤销）。打开这里的开关后，它们会先作为建议，等你确认。':
    'Experiences and states the AI records after finalizing take effect directly by default (you can edit them or undo a whole batch any time). Turn these switches on to have them come in as suggestions awaiting your confirmation.',
  '卡片按这个维度的取值分组。': "Cards are grouped by this dimension's values.",
  '点取值筛选人物：同一维度里多选是"或"，不同维度之间是"且"。':
    'Click values to filter characters: multiple values in one dimension mean "or", across dimensions "and".',
  '拖动看到某一章为止的人物关系：之后才出现的关系不显示，已经结束的关系也不显示。':
    "Drag to see relationships as of a chapter: relationships that appear later aren't shown, nor are ones that have ended.",
  '人物圆点按这个维度的取值上色。': "Character dots are colored by this dimension's values.",
  '选中一个人物后，只看和他 / 她直接相关的人（1 层），或者再往外一层（2 层）。':
    'With a character selected, show only people directly connected to them (1 hop), or one more step out (2 hops).',
  '每章定稿时 AI 的一次人物更新是一批。整批撤销会删掉这批记下的经历、状态，以及还没处理的关系和新人物建议；你已经接受的不受影响。':
    'Each AI character update on finalizing a chapter is one batch. Undoing a batch deletes the experiences and states it recorded, plus unhandled relationship and new-character suggestions; anything you already accepted is unaffected.',
  'AI 发现这一章和人物已有的状态、经历可能矛盾（比如已死的人又说话了）。去正文核对，确认没问题可以忽略。':
    "The AI found something in this chapter that may contradict a character's existing state or experiences (e.g. a dead character speaks). Check the text; if it's fine, ignore it.",
  '别名、昵称、称号。写作时正文或对话里提到别名，也会把这个人物的设定带给 AI。':
    "Aliases, nicknames, titles. When an alias is mentioned in the text or chat while writing, this character's profile is sent to the AI too.",
  '每个分类维度选一个取值；自由标签随便写，比如"主角团""已退场"。':
    'Pick one value per category dimension; free tags are anything you like, e.g. "Main cast", "Written out".',
  '人物截至最新一章的状态。写下一章时，AI 会拿到截至上一章的状态。点"历史"看每一章是怎么变的。':
    'The character\'s state as of the latest chapter. When writing the next chapter, the AI gets the state as of the previous chapter. Click "History" to see how it changed chapter by chapter.',
  '手动记一条状态：从选定的章节开始生效。':
    'Record a state by hand, effective from the chosen chapter.',
  '这个人物的所有关系，括号里是从第几章开始、到第几章结束。':
    "All of this character's relationships; the parentheses show the chapter where each starts and ends.",
  '手动加一条关系。"从第几章开始"不选，表示故事开始前就有。':
    'Add a relationship by hand. Leave "Starting chapter" empty if it existed before the story starts.',
  '这个人物每一章的重要经历。⭐ 越多越重要；写作时会带上最近的重要经历。':
    "This character's important experiences, chapter by chapter. More ⭐ means more important; recent important experiences are included when writing.",
  '打开这一章，选中这件事对应的原文。':
    'Open this chapter and select the text for this experience.',
  '在故事图上找到这件事对应的事件节点。': 'Find the matching event node on the story map.',
  '这个人物在哪些章出场、被提到几次（按名字、关键词和别名数出来的）。':
    "Which chapters this character appears in and how often they're mentioned (counted by name, keywords and aliases).",
  '在设定集里打开这个人物的完整档案（画像、分段描述）。':
    "Open this character's full profile (portrait, section descriptions) in the bible.",
  'AI 在正文里发现的新人物。可以改名字和简介再加入设定集。':
    'New characters the AI found in the text. Edit the name and summary before adding them to the bible.',
  'AI 觉得这两个条目是同一个人。合并后名字、别名、标签、经历、关系都并到前一个人身上，后一个条目删除。':
    'The AI thinks these two entries are the same person. Merging moves names, aliases, tags, experiences and relationships onto the first one and deletes the second entry.',
  '人物档案分成几段来写（外貌、说话方式……）。\n写作时 AI 按段读取；每段可以设置什么时候发给 AI。':
    "The character profile is written in sections (appearance, way of speaking…).\nThe AI reads it section by section when writing; each section can be set for when it's sent to the AI.",
  '上传参考照片（可以多张）。照片只保存在本机，只有点"AI 描述"时才会发给你设置的视觉模型。':
    'Upload reference photos (several is fine). Photos are stored only on this machine and sent to your configured vision model only when you click "AI describes".',
  '照片用途。决定这张照片用来描述哪些分段，例如头像 → 外貌、全身 → 体态与穿着。':
    'What the photo is for. Determines which sections it describes, e.g. face → appearance, full body → posture and clothing.',
  '给 AI 的补充说明，例如"只参考手的形状，不要参考指甲颜色"。':
    'Extra notes for the AI, e.g. "use only the hand shape, ignore the nail color".',
  '这张照片用来描述哪些分段。换照片用途时会自动换成默认对应关系。':
    "Which sections this photo describes. Changing the photo's use resets this to the default mapping.",
  '让 AI 看照片，为对应的分段写描述。\n空的分段直接填入；已经写了内容的分段只给出建议，由你决定要不要用。':
    'Let the AI look at the photos and write descriptions for the matching sections.\nEmpty sections are filled in directly; sections that already have content only get suggestions for you to accept or not.',
  'AI 只改表达、不改事实：保留你写下的所有设定和关键措辞。\n结果会以对比的形式给你看，可以接受、拒绝，或者改一改再接受。':
    'The AI changes only the wording, not the facts: everything you wrote and key phrasing is kept.\nThe result is shown as a comparison to accept, reject, or edit before accepting.',
  '勾选后 AI 可以补充新的细节（有照片时会参考照片）；不勾选则只改写法。':
    'When ticked, the AI may add new details (using the photos if any); otherwise it only rewrites.',
  '把这段没分段的文字交给 AI，按内容拆到各个分段里。原文措辞尽量保留。':
    'Hand this unsectioned text to the AI to split into the sections by content, keeping the original wording as much as possible.',
  '写作时什么时候把这一段发给 AI：\n总是 —— 人物被提到就发；提到关键词时 —— 正文/对话里出现指定词才发；不注入 —— 只留作资料。':
    'When this section is sent to the AI while writing:\nAlways — whenever the character is mentioned; When keywords appear — only when specific words appear in the text / chat; Never inject — reference only.',
  '这个分段的每次修改（手写、AI 描述、润色）都有记录，可以回到任意一次。':
    'Every change to this section (handwritten, AI description, polish) is recorded; you can go back to any of them.',
  '在这个人物里隐藏这一段（不影响其他人物，内容保留，可以恢复）。':
    'Hide this section for this character (other characters unaffected; content kept and restorable).',
  '所有人物共用的分段列表。可以增删、改名、排序，也可以让 AI 根据你的世界观建议特有的分段（例如"种族""境界"）。':
    'The list of sections shared by all characters. Add, remove, rename and reorder them, or let the AI suggest sections particular to your world (e.g. "Race", "Cultivation realm").',
  'AI 读取设定集、简介和大纲，建议这个世界特有的分段。你挑选后才会加入。':
    "The AI reads the bible, description and outline and suggests sections particular to this world. They're added only after you pick them.",
  '导出为 SillyTavern 角色卡 PNG：头像作为卡面，分段合并进 description / personality / scenario。':
    'Export as a SillyTavern character card PNG: the face photo becomes the card image, and sections are merged into description / personality / scenario.',
  '整体文风，例如"冷峻克制，短句为主"或"轻快幽默"。':
    'Overall style, e.g. "cold and restrained, mostly short sentences" or "light and humorous".',
  '例如"第三人称限知，跟随林夏"或"第一人称"。':
    'e.g. "third person limited, following Lin Xia" or "first person".',
  '例如"过去时"。中文写作一般可以不填。': 'e.g. "past tense". Often unnecessary for Chinese prose.',
  '例如"对话多、描写少，每章结尾留悬念"。':
    'e.g. "lots of dialogue, little description, a cliffhanger at the end of each chapter".',
  '不希望出现的词句，例如 AI 腔的"不禁""仿佛""嘴角勾起一抹弧度"。':
    'Words and phrases you don\'t want, e.g. AI-isms like "couldn\'t help but", "as if", "a smile tugged at her lips".',
  '一两段你喜欢的文字，AI 会模仿语感，但不照搬内容。':
    'A paragraph or two of writing you like; the AI imitates its feel without copying the content.',
  // labels.ts
  规划写作: 'Planned',
  '确认大纲 → 确认本章节拍 → 整章写作（推荐）':
    'Confirm outline → confirm chapter beats → write whole chapter (recommended)',
  逐节拍: 'Beat by beat',
  '确认节拍后，一次只写一个节拍，满意了再写下一个':
    "After confirming beats, write one beat at a time; move on when you're happy",
  共写接龙: 'Co-write',
  '你在正文里写一段，点"AI 接一段"让 AI 接着写一段，轮流来':
    'You write a passage in the text, click "AI continues" and the AI writes the next one — taking turns',
  自由续写: 'Freeform',
  '不需要节拍，根据前文和一句话指令接着写':
    'No beats needed; continue from the existing text and a one-line instruction',
  快速: 'Quick',
  'AI 自行规划节拍并直接写完整章': 'The AI plans beats itself and writes the whole chapter',
  聊天: 'Chat',
  写作: 'Write',
  修订: 'Revise',
  未开始: 'Not started',
  规划中: 'Planning',
  草稿: 'Draft',
  定稿: 'Final',
  'AI 写作': 'AI writing',
  手动编辑: 'Manual edit',
  恢复: 'Restore',
  'AI 修订': 'AI revision',
  地点: 'Place',
  势力: 'Faction',
  物品: 'Item',
  设定: 'Setting',
  且含任一: 'and any',
  且含全部: 'and all',
  且都不含: 'and none',
  且不全含: 'and not all',
  手动创建: 'Created manually',
  'AI 提议': 'AI proposal',
  'ST 世界书': 'ST world book',
  'ST 角色卡': 'ST character card',
  草稿抽取: 'Draft extraction',
};
