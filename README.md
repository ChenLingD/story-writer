# Story Writer

**中文** | [English](README.en.md)

本地运行的 AI 故事写作 harness：对话 + 按章节的 artifact 面板，结构化管理设定、大纲、版本与分支。

当前阶段：**M5 完成（M5a 导入导出、M5b 一致性与修改影响分析；M1、M2、M2.4、M4、M5 待用户验收；M2.5、M3、M3.6 已验收）**

📖 **[使用说明（带截图）](docs/guide.md)**：安装、接上模型、从构思到成章、修改、故事线、故事图、人物、修改影响检查、导入导出。

![界面总览](docs/images/guide/09-layout.png)

界面支持中文 / English 切换（右上角 **中文 / EN**）。只切换界面文字；对话、正文、设定这些你写的内容和发给 AI 的提示词都不翻译。

## 运行

需要 Node ≥ 24（使用内置 `node:sqlite`）。

**Windows 最简单的方式**：双击根目录的 `start.cmd` 启动（第一次会自动安装依赖，准备好后自动打开浏览器），双击 `stop.cmd` 停止。写完直接关浏览器也可以，没发出去的文字和没保存的修改都会留着，下次双击 `start.cmd` 接着写。上次没关干净导致启动失败时，start.cmd 会先自动清理。

```bash
npm install
npm run dev        # 后端 http://127.0.0.1:8787 + 前端 http://127.0.0.1:5173
npm test           # 单元 + 集成测试
npm run test:e2e   # 浏览器端到端测试（首次需 npx playwright install chromium）
npm run lint       # ESLint + TypeScript 类型检查
npm run i18n:check # 检查界面文案都有英文翻译（apps/web/src/locales/en.ts）
npm run docs:screens  # 重新生成使用说明里的截图（docs/images/guide）
```

数据保存在 `data/story.db`（不进 git）。

## 目录

```
apps/server     Hono 后端（harness、LLM 适配、SQLite）
apps/web        React 前端
packages/shared 前后端共享类型与解析器
docs/           需求、架构、数据模型、界面、里程碑
```

## 文档

- [产品需求 PRD](docs/PRD.md)
- [架构设计](docs/architecture.md)
- [界面设计](docs/ui.md)
- [数据模型](docs/data-model.md)
- [提示词设计](docs/prompts.md)
- [里程碑与验收清单](docs/milestones.md)
- [人工核查清单](docs/acceptance.md)（验收结果、发现的问题都记在这里）
- [架构决策记录](docs/adr/)

## 许可证

[MIT](LICENSE)：可以自由使用、修改、分发（包括商用），只需保留版权和许可声明。
