/**
 * 后端预置的默认内容（新项目自动生成的构思必备项、人物分段模板、状态字段、默认故事线名等）。
 * 这些是项目数据，会原样发给 AI；英文界面下只在"显示时"翻译，而且只有和默认文字完全一致时才翻，
 * 作者改过的内容原样显示。
 */
export const enData: Record<string, string> = {
  // 默认故事线
  主线: 'Main',
  // 构思必备项（repo/agenda.ts）
  核心设定: 'Premise',
  '故事的前提是什么：世界、关键规则、"如果……会怎样"。':
    'What is the story\'s premise: the world, key rules, the "what if…".',
  主角: 'Protagonist',
  '主角是谁，想要什么，缺什么。': 'Who the protagonist is, what they want, what they lack.',
  核心冲突: 'Core conflict',
  '主要矛盾是什么，阻力或对手来自哪里。':
    'What the main conflict is, and where the resistance or opposition comes from.',
  类型与基调: 'Genre and tone',
  '什么类型的故事，希望读者读完是什么感受。':
    'What kind of story it is, and how you want readers to feel at the end.',
  结局方向: 'Ending direction',
  '大致往哪里收：可以只是一个倾向。': 'Roughly where it ends up — a leaning is enough.',
  主线走向: 'Main plot line',
  '从开头到结局，中间经过哪几次大的转折。一两句话串起来就行。':
    'The major turns between the opening and the ending. One or two sentences is enough.',
  // 人物分段模板（repo/portrait.ts）
  外貌: 'Appearance',
  '脸、眼睛、发型、肤色、年龄感等看得见的特征':
    'Visible features: face, eyes, hairstyle, skin tone, apparent age',
  体态与穿着: 'Build and clothing',
  '身材、姿态、习惯动作、常穿的衣服': 'Build, posture, habitual gestures, usual clothes',
  说话方式: 'Way of speaking',
  '语气、用词习惯、口头禅、说话节奏': 'Tone, word choice, catchphrases, rhythm of speech',
  性格: 'Personality',
  '性格特点、价值观、矛盾之处': 'Traits, values, contradictions',
  背景: 'Background',
  '出身、经历、现在的处境': 'Origins, history, current situation',
  人际关系: 'Relationships',
  和其他人物的关系: 'Relationships with other characters',
  新分段: 'New section',
  // 默认状态字段（repo/characters.ts）
  所在位置: 'Location',
  现在在哪里: 'Where they are now',
  '生死 / 健康': 'Alive / health',
  '活着、受伤、重病、死亡……': 'Alive, injured, seriously ill, dead…',
  情绪状态: 'Mood',
  此刻的情绪和心态: 'Their emotions and state of mind right now',
  持有的重要物品: 'Key items held',
  '身上带着、掌握着的关键东西': 'Key things they carry or control',
  已知的秘密: 'Secrets known',
  '他 / 她知道了什么别人不知道的事': "What they know that others don't",
  所属阵营: 'Faction',
  '站在哪一边、属于哪个组织': 'Which side they are on, which organization they belong to',
};

/** notFound('X') 里的 X */
export const enNouns: Record<string, string> = {
  上下文快照: 'Context snapshot',
  事件: 'Event',
  修改记录: 'Change record',
  修订: 'Revision',
  关系: 'Relationship',
  冲突: 'Conflict',
  分段: 'Section',
  分类维度: 'Category dimension',
  别名: 'Alias',
  图片: 'Image',
  图片文件: 'Image file',
  对话: 'Conversation',
  建议: 'Suggestion',
  待办: 'To-do item',
  待圆事项: 'Loose end',
  批注: 'Comment',
  提议: 'Proposal',
  故事线: 'Storyline',
  更新记录: 'Update batch',
  标签: 'Tag',
  模型服务: 'Model service',
  消息: 'Message',
  版本: 'Version',
  状态: 'State',
  状态字段: 'State field',
  章节: 'Chapter',
  节点: 'Node',
  设定条目: 'Bible entry',
  连线: 'Edge',
  项目: 'Project',
};
