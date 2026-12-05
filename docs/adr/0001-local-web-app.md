# ADR-0001 本地 Web 应用 + node:sqlite

- 状态：已接受 · 2026-12-05

## 背景
单用户写作工具，需要文件导入导出、安全保存 API key、长期保存大量版本数据。

## 决定
前端 Vite + React，后端 Node + Hono，只监听 127.0.0.1；数据存 Node 内置 `node:sqlite`。

## 理由
- 比纯前端安全（key 不暴露在浏览器存储）、数据更可靠。
- 比 Electron/Tauri 开发快；后续可原样包成桌面应用。
- `node:sqlite` 免原生模块编译，Windows 上零配置。

## 后果
需要同时运行前后端（用一个 `npm run dev` 脚本解决）。
