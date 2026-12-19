/**
 * 后端返回的提示（错误信息、进度）的英文。后端始终用中文，前端在英文界面下按整句或规则翻译；
 * 没收录的提示原样显示中文。
 */
export const enServer: Record<string, string> = {
  '规则写得不对（不是有效的正则表达式）': 'The rule is not a valid regular expression',
  请填写切分规则: 'Enter a splitting rule',
  '按这个规则没有找到任何章节标题，整份草稿会作为一章':
    'No chapter titles match this rule; the whole draft will become one chapter',
  '不能删除正在使用的故事线，请先切换到别的线':
    "Can't delete the storyline in use; switch to another storyline first",
  不能和自己合并: "Can't merge an entry with itself",
  关系的两端不能是同一个人: 'Both ends of a relationship must be different people',
  分段键不能重复: 'Section keys must be unique',
  '别名为空，或者已经有了': 'The alias is empty or already exists',
  '只支持 PNG、JPEG、WebP、GIF 图片': 'Only PNG, JPEG, WebP and GIF images are supported',
  '只有 AI 的非正文回复可以重新解析': 'Only AI replies that are not story text can be re-parsed',
  只能对用户消息重新生成: 'Only user messages can be regenerated',
  '图片太大（超过 20MB）': 'Image too large (over 20 MB)',
  '备份文件损坏（backup.json 不是有效的 JSON）':
    'The backup file is corrupted (backup.json is not valid JSON)',
  对话不存在: 'Conversation not found',
  '导入的章节里没有正文，没有可整理的内容':
    'The imported chapters have no text, so there is nothing to organize',
  '已经是最早的一步，没有可撤销的了': 'This is the earliest step; nothing more to undo',
  '当前正文不是 AI 刚接写的一段，没有可撤回的':
    "The current text isn't the passage the AI just wrote; nothing to undo",
  批注不能为空: "Comment can't be empty",
  找不到修改前的版本: "Can't find the version before the edit",
  '本章的节拍都写完了。可以继续修改，或者标记定稿。':
    'All beats in this chapter are written. Keep editing, or mark it as final.',
  '模型没有按批注给出修改，请重试':
    "The model didn't produce edits from the comments; please retry",
  'AI 想得太久，输出额度用完了还没写出完整结果。再试一次通常就行；反复出现时，在设置里把"单次最大输出"调大。':
    'The AI spent its whole output limit thinking and never finished the result. Trying again usually works; if it keeps happening, raise "Max output tokens per call" in Settings.',
  '先写几句你想要什么，再让 AI 润色': 'Write a few words about what you want first, then polish',
  'AI 没有写出润色后的内容。你的原文没有变，可以再试一次。':
    "The AI didn't return any polished text. Your original is unchanged; you can try again.",
  'AI 用了不存在的变量，这次结果不能用。你的原文没有变，可以再试一次。':
    "The AI used a variable that doesn't exist, so this result can't be used. Your original is unchanged; you can try again.",
  '只能改有冲突的这一章，或者它前面的章节':
    'You can only change the conflicting chapter or one before it',
  没有要应用的改动: 'There are no changes to apply',
  'AI 想得太久，输出额度用完了还没写出内容。再试一次通常就行；反复出现时，在设置里把"单次最大输出"调大。':
    'The AI thought for so long that it used up its output limit before writing anything. Trying again usually works; if it keeps happening, raise "Max output per request" in Settings.',
  '模型没有返回任何内容。点“重新生成”再试一次；反复出现时，换一个模型试试。':
    'The model returned nothing. Click "Regenerate" to try again; if it keeps happening, try another model.',
  '生成到一半时，Story Writer 的服务重启或关闭了，这次回复没有完成。点“重新生成”再试一次。':
    'The Story Writer service restarted or closed while generating, so this reply did not finish. Click "Regenerate" to try again.',
  '和模型服务的连接中途断了，没有收到完整结果。一般是网络波动，再试一次就行。':
    'The connection to the model service dropped before the full result arrived. Usually a network hiccup; just try again.',
  模型没有按格式返回建议: "The model didn't return suggestions in the expected format",
  模型没有给出修改建议: "The model didn't suggest any changes",
  '模型没有给出改写后的文字，请重试': "The model didn't return rewritten text; please retry",
  '模型没有返回内容，请重试': 'The model returned nothing; please retry',
  模型没有返回可用的分段内容: "The model didn't return usable section content",
  模板不存在: 'Template not found',
  '正在检查这一章的修改，请稍等': "This chapter's edit is being checked; please wait",
  '正文在撤销之后又改过了，不能重做':
    'The text changed after the undo, so it can no longer be redone',
  '正文里找不到要改的原文了（可能已经改过），没有应用。':
    "Couldn't find the original text to change (it may have been edited); not applied.",
  '正文里找不到这段原文了（可能已经改过），没有应用。':
    "Couldn't find this passage in the text (it may have been edited); not applied.",
  没有上下文快照: 'No context snapshot',
  没有可重做的了: 'Nothing to redo',
  没有待应用的修改: 'No pending edits to apply',
  没有收到图片: 'No image received',
  '没有照片对应要描述的分段：请在照片上设置"用于描述"的分段':
    'No photo maps to the sections to describe: set the sections each photo describes',
  没有要导入的条目: 'Nothing to import',
  '没有选择模型，请在设置中为该服务选择默认模型':
    'No model selected; choose a default model for this service in Settings',
  没有需要处理的批注: 'No comments to process',
  没有需要拆分的内容: 'Nothing to split',
  没有需要提取的定稿章节: 'No finalized chapters to extract',
  没有需要跟踪的定稿章节: 'No finalized chapters to track',
  版本不属于该章节: "The version doesn't belong to this chapter",
  章节不存在: 'Chapter not found',
  要修改的条目已不存在: 'The entry to change no longer exists',
  '设定集、简介和大纲都还是空的，AI 没有依据来建议分段':
    'The bible, description and outline are all empty, so the AI has nothing to base sections on',
  设定集里还没有人物: 'There are no characters in the bible yet',
  请先上传参考照片: 'Upload a reference photo first',
  请先在正文里选中要批注的文字: 'Select the text to comment on first',
  请先选择一个章节: 'Select a chapter first',
  请先选择模型: 'Select a model first',
  请写下打算怎么圆回来: 'Write down how you plan to tie it up',
  请写下批注内容: 'Write the comment',
  请填写人物名字: 'Enter the character name',
  请填写故事线名称: 'Enter the storyline name',
  请填写标签: 'Enter a tag',
  请填写状态名称: 'Enter the state name',
  请填写自定义要求: 'Enter your custom instructions',
  请选择备份文件: 'Choose a backup file',
  请选择要对比的故事线: 'Choose a storyline to compare',
  还没有未解决的批注: 'No unresolved comments',
  '还没有配置模型服务，请先在设置中添加': 'No model service configured; add one in Settings first',
  这一章没有还没检查的修改: 'This chapter has no unchecked edits',
  这一章还没有正文: 'This chapter has no text yet',
  '这一章还没有正文，没有可修改的内容':
    'This chapter has no text yet, so there is nothing to revise',
  '这一章还没有正文，没法续写': 'This chapter has no text yet, so it cannot be continued',
  '这不是 Story Writer 的项目备份': "This isn't a Story Writer project backup",
  '这不是 Story Writer 的项目备份（缺少 backup.json）':
    "This isn't a Story Writer project backup (backup.json is missing)",
  这不是正文修改: "This isn't a text edit",
  这个分段没有待确认的内容: 'This section has nothing awaiting confirmation',
  '这个备份来自更新版本的 Story Writer，请先更新程序再恢复':
    'This backup comes from a newer Story Writer; update the app before restoring',
  这个条目不是人物: "This entry isn't a character",
  这个节点已经在图上了: 'This node is already on the map',
  '这个节点已经在图上了，要删除请用删除':
    'This node is already on the map; use Delete to remove it',
  这个节点没有待确认的修改: 'This node has no changes awaiting confirmation',
  这条修改已经处理过了: 'This edit has already been handled',
  这条修改已经检查过了: 'This edit has already been checked',
  '这条关系已经生效，要删除请用删除':
    'This relationship is already in effect; use Delete to remove it',
  '这条冲突没有可以直接替换的原文，可以选"圆回来"或手动修改':
    'This conflict has no passage that can be replaced directly; choose "Tie up later" or edit by hand',
  这条提议已经处理过了: 'This proposal has already been handled',
  连线的两端不能是同一个节点: 'Both ends of an edge must be different nodes',
  '选中的分段还没有内容，先写一点再润色':
    'The selected sections are empty; write something before polishing',
  重新生成需要指定用户消息: 'Regenerating requires a user message',
  '当前写作节奏需要先确认本章节拍。可以先规划节拍，或把本章节奏切换为"直接写"/"自由续写"。':
    'The current writing pace needs this chapter\'s beats confirmed first. Plan beats, or switch this chapter\'s pace to "Direct" / "Freeform".',
  '连接模型服务超时（网络不稳定，或需要代理才能访问）。可以点“重新生成”再试一次。':
    'Timed out connecting to the model service (unstable network, or a proxy is needed). Click "Regenerate" to try again.',
  '连不上模型服务（网络问题，或 Base URL 填错了）。检查网络后点“重新生成”再试。':
    'Can\'t reach the model service (network problem, or wrong Base URL). Check your network and click "Regenerate".',
};

/** 带变量的提示：按顺序匹配，第一条命中的生效 */
export const enServerPatterns: [RegExp, string][] = [
  [
    /^API key 无效或已失效，请到设置里检查(（.*）)?$/s,
    'Invalid or expired API key; check it in Settings $1',
  ],
  [
    /^账户余额不足，请到服务商后台充值(（.*）)?$/s,
    'Insufficient balance; top up with your provider $1',
  ],
  [
    /^找不到这个模型或接口，请到设置里检查模型名和 Base URL(（.*）)?$/s,
    'Model or endpoint not found; check the model name and Base URL in Settings $1',
  ],
  [
    /^请求太频繁或额度已用完，稍等一会儿再试(（.*）)?$/s,
    'Too many requests or quota used up; wait a moment and try again $1',
  ],
  [
    /^模型服务暂时出错（(\d+)），稍后点“重新生成”再试(（.*）)?$/s,
    'The model service had a temporary error ($1); click "Regenerate" again later $2',
  ],
  [
    /^等了 (\d+) 分钟，AI 一直没有新内容，已经停下。.*$/s,
    'Stopped after $1 minutes with nothing new from the AI. The model service may be busy or the network stuck; click "Regenerate" to try again.',
  ],
  [/^恢复失败：(.*)$/s, 'Restore failed: $1'],
  [/^摘要生成失败：(.*)$/s, 'Summary generation failed: $1'],
  [/^获取模型列表失败：(.*)$/s, 'Failed to fetch model list: $1'],
  [/^读不了这个文件：(.*)$/s, "Can't read this file: $1"],
  [/^设定集里已经有「(.*)」了$/s, 'The bible already has "$1"'],
  [
    /^暂不支持自动应用「(.*)」类提议$/s,
    'Proposals of kind "$1" can\'t be applied automatically yet',
  ],
  [/^改了第(\d+)章$/, 'Changed chapter $1'],
  [
    /^AI 没有给出能用的改法(?:：(.*))?。可以写明想怎么改，再试一次。$/s,
    "The AI didn't give a usable fix. Say how you want it changed and try again. $1",
  ],
  [/^模型没有按格式返回(.*)$/s, "The model didn't return $1 in the expected format"],
  [/^正在为第(\d+)章《(.*)》生成摘要…$/s, 'Generating summary for chapter $1 "$2"…'],
  [/^回复写完了，正在记下定好的内容…$/, 'Reply finished. Recording what you decided…'],
  [/^这一轮没能自动登记：(.*)$/s, "Couldn't record this round automatically: $1"],
  [/^第(\d+)章摘要生成失败，已跳过：(.*)$/s, 'Summary for chapter $1 failed and was skipped: $2'],
];
