# Solagen — AI Assistant with Floating Orb Interface

Solagen 是一个桌面 AI 助手，拥有独特的悬浮球交互界面。支持对话、番茄钟、任务管理、终端命令等功能。

## ✨ 功能

- **💬 AI 对话** — 与 AI 聊天，支持流式输出、思考过程展示
- **🍅 番茄钟** — 倒计时 / 正计时，自定义标签，专注统计
- **📋 任务管理** — 待办/已完成分页，双击编辑，与番茄钟联动
- **⚡ Shell 终端** — 内置终端面板，支持多标签页、`cd` 路径切换
- **💾 本地存储** — 对话记录、番茄钟统计、任务数据全部存储在本地文件
- **🧩 技能系统** — 可编写自定义技能指令扩展 AI 能力
- **🎨 多主题** — 液态玻璃、琥珀熔金、暗夜星云、冰晶、Apple Glass 等多种视觉风格

## 🚀 快速开始

### 前置要求

- Node.js 18+
- npm / yarn / pnpm

### 安装

```bash
# 克隆仓库
git clone https://github.com/你的用户名/solagen.git
cd solagen

# 安装依赖
npm install

# 启动开发模式
npm run dev
```

### 使用

启动后会打开一个悬浮 Orb 窗口：

1. **左键点击 Orb** — 打开聊天面板
2. **右键点击 Orb** — 打开菜单（切换主题、打开对话框、配置 API）
3. **Hover Orb** — 弹出轨道菜单（对话、记忆、任务、番茄钟、商店）
4. **拖拽 Orb** — 移动窗口位置

### 配置 API

首次使用需要在菜单中配置 AI 接口：

- 右键 Orb → 配置 API
- 填写 API Base URL 和 API Key
- 支持任意兼容 OpenAI 格式的 API（OpenAI、DeepSeek、Anthropic 等）

## 🛠 构建

```bash
# 构建 UI 部分
npm run build

# 构建可执行文件（Windows）
npm run build:exe
```

构建产物在 `release/` 目录。

## 📁 项目结构

```
solagen/
├── src/                    # 前端源码
│   ├── components/         # React 组件
│   │   ├── AuraOrb/        # 悬浮球 + 轨道菜单
│   │   ├── Pomodoro/       # 番茄钟
│   │   ├── Task/           # 任务管理
│   │   ├── ChatBubble/     # 聊天面板
│   │   ├── InputPanel/     # 输入面板
│   │   ├── DialogLayout/   # 对话框模式
│   │   ├── ConsolePanel/   # 终端面板
│   │   └── RightPanel/     # 侧栏终端
│   ├── services/           # 业务逻辑（番茄钟、任务、API）
│   ├── store/              # Zustand 状态管理
│   ├── types/              # TypeScript 类型定义
│   ├── hooks/              # 自定义 Hooks
│   └── App.tsx             # 应用入口
├── electron/               # Electron 主进程
│   ├── main.ts             # 主进程入口
│   └── preload.ts          # 预加载脚本（IPC 桥接）
└── package.json
```

## 🧩 技能系统

Solagen 支持自定义技能。技能是一段指令文本，在 AI 对话时自动注入上下文，让 AI 按照你的要求执行特定任务。

## 📄 数据存储

所有用户数据存储在本地 `data/store/` 目录：

- `solagen-chat-store.json` — 对话记录
- `pomodoro-history.json` — 番茄钟统计
- `tasks-data.json` — 任务数据

## 📝 License

MIT
