/** 界面文案集中管理，预留 i18n（PRD §5） */
export const zh = {
  appName: 'Story Writer',
  storyline: '故事线',
  mainline: '主线',
  storyMap: '故事图',
  characters: '人物',
  settings: '设置',
  chapters: '章节目录',
  outline: '大纲',
  newChapter: '新章节',
  import: '导入',
  export: '导出',
  chat: '对话',
  inputPlaceholder: '和 AI 聊聊你的故事…（Enter 发送，Shift+Enter 换行）',
  tabs: {
    text: '正文',
    outline: '大纲',
    bible: '设定集',
    style: '风格卡',
    timeline: '时间线与伏笔',
  },
  emptyArtifact: '还没有章节。先在左边对话里聊聊你想写的故事吧。',
  serverOk: '后端已连接',
  serverDown: '后端未连接',
} as const;

export const t = zh;
