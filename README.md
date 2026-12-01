# Atoms Demo — 智能体驱动的 Web 应用生成与可视化预览工作台

一个受 [Atoms](https://atoms.dev/) 启发构建的可运行 AI Agent 应用原型。免注册即用，支持通过自然语言驱动 AI 工程师（**Alex**）与多智能体团队（**Mike · Sarah · Alex**）完成需求规划、多文件 React/TypeScript/Tailwind 代码生成、沙箱实时预览、**Visual Edit 点选微调**、版本回滚/克隆及独立公网发布。

---

## 核心能力闭环

1. **Atoms 风格首页与工作台（免注册）**
   - 极简深色 UI，首页提供居中 Prompt Composer、`发现 / 项目 / 模板` 三标签画廊（内置 6 个可真实交互运行的应用模板，支持在线预览与一键 **克隆 Remix**）。
2. **非套壳多智能体编排引擎（DeepSeek API + 工具循环 + 显式状态机）**
   - **Engineer Mode（默认 Alex）** 与 **Team Mode（Mike 团队负责人 → Sarah 产品与交互设计 → Alex 全栈工程师）** 自由切换；
   - **Build / Plan 双模式**：`Plan` 模式先输出结构化计划卡并进入 `awaiting_approval` 状态，用户确认后才解锁文件写入工具（Human-in-the-Loop）；
   - **Tool Registry + Zod Schema + 自动编译预检**：所有工具（`list_files`、`read_file`、`write_files`、`delete_file`、`validate_build`、`emit_plan`、`delegate_brief`）均经严格 Schema 校验并输出 **Tool Receipt**，渲染为可折叠 `已处理 N 步` 活动卡；服务端写完代码后自动运行 `validate_build`，发现编译/依赖错误自动触发最多 2 轮自修复重试；
   - 支持 **中途停止（AbortController）** 与多轮增量迭代，每次有效构建自动沉淀 **Version N 里程碑卡**。
3. **自研轻量浏览器端多文件沙箱预览与代码工作台**
   - 客户端 `sucrase` 毫秒级编译多文件 `.tsx/.ts` + 自托管 `public/vendor/sandbox-libs.js`（React 19 + ReactDOM + Lucide Icons，零外部 Bundler 依赖）；
   - 严格隔离 `<iframe sandbox="allow-scripts allow-forms allow-modals allow-popups">`（不含 `allow-same-origin`）；
   - 支持桌面/移动端视口切换、刷新、新窗口打开、Console 日志捕获、**Issue Report → 一键 Resolve 自动修复**；
   - Code 视图支持文件树检索、在线编辑保存热更新、**行级 Diff 对比**与 **一键导出 ZIP**。
4. **延展亮点 1：Visual Edit（可视化元素点选 + Pin 草稿批量回写源码）**
   - 预览底部 Design Toolbar 开启 **`选择元素`** → 悬停高亮 DOM 与标签 → 点击弹出上下文编辑栏（改文案、字号、文字色、背景色、对齐与自然语言要求）并**即时预览**；
   - 支持 **Pin 最多 5 条草稿**，一键统一发送给 Alex 精准写回源代码，以及全局 **Theme 主题预设**切换。
5. **延展亮点 2：云端持久化 + Project History + 独立发布 `/p/[slug]`**
   - 统一 `StorageAdapter`：Vercel 生产环境自动对接 **Neon Serverless Postgres**（首次访问自动建表），本地无数据库时自动回退 `.data/atoms-demo.json`（含损坏文件隔离恢复）；
   - History 抽屉支持 **Versions 恢复（Restore）/ 克隆（Remix）** 与 **Messages 关键词搜索定位**；
   - **`发布（Publish）`** 生成独立只读公网链接 `/p/[slug]`，开发态与线上版严格隔离。

---

## 系统架构与四个边界

```text
用户输入 / Visual Edit 草稿
   │
   ▼  Zod 校验 + IP 限流 (429) + 幂等/并发锁 (409)
POST /api/projects/[id]/runs (SSE)
   │
   ▼  AgentRun 显式状态机 (queued → planning/awaiting_approval → executing → validating → completed)
DeepSeek Function Calling ◄──► Tool Registry (list/read/write/delete/validate_build/emit_plan)
   │                                  │
   │  Tool Receipt (SSE)              ▼ 服务端 sucrase 编译 + 依赖白名单预检 (最多自动重试 2 次)
   ▼                           原子提交 VersionEntity + MessageEntity
StorageAdapter (单一事实源: Neon Postgres / 本地 JSON 文件)
   │
   ▼
Workspace UI (ChatPanel / Sandboxed Preview + Visual Edit Bridge / CodePane + Diff / History / /p/[slug])
```

- **数据边界**：服务端数据库为唯一事实源；UI 临时草稿/视口状态不污染落盘数据；所有 JSON 字段经 `safeParse` 读取，损坏自动降级不崩溃。
- **状态边界**：`src/lib/agent/state-machine.ts` 严格约束合法状态转移；超时 > 90s 的异常中断 Run 自动解锁防死锁。
- **工具边界**：Plan 审批态关闭 `allowMutations` 门禁；写操作先进入 Run 内暂存区，仅构建预检通过后原子落盘新 Version。
- **运行时边界**：`DEEPSEEK_API_KEY` 与 `DATABASE_URL` 仅服务端读取；前端与 Git 仓库零密钥；预览 iframe 不含 `allow-same-origin`。

---

## 本地运行与验证

### 1. 环境准备

- Node.js `>= 20.11`
- DeepSeek API Key（[platform.deepseek.com](https://platform.deepseek.com/)）

### 2. 安装与配置

```bash
git clone <your-public-repo-url>
cd atoms-demo
npm install
cp .env.example .env.local
```

在 `.env.local` 中填入你的 `DEEPSEEK_API_KEY`（本地测试可不填 `DATABASE_URL`，会自动使用 `.data/atoms-demo.json` 持久化）：

```bash
DEEPSEEK_API_KEY=sk-xxxxxxxx
# 可选：配置 Neon Postgres 连接串以启用云端数据库持久化
# DATABASE_URL=postgres://...
```

### 3. 启动与校验命令

```bash
npm run dev        # 启动本地开发服务器 (http://localhost:3000)
npm run typecheck  # TypeScript 严格类型检查
npm run test       # Vitest 领域单元测试（Schema/状态机/Tool/编译器/限流/持久化）
npm run build      # 构建自托管沙箱运行库 + Next.js 生产构建
npm run start      # 运行生产构建
```

---

## 一键部署到 Vercel + Neon Postgres

1. 将仓库推送到公开的 GitHub 仓库，并在 Vercel 导入该项目；
2. 在 Vercel 项目面板进入 **Storage → Create Database → Neon**，约 30 秒创建 Serverless Postgres 并绑定到项目（Vercel 会自动注入 `DATABASE_URL`）；
3. 在 Vercel **Settings → Environment Variables** 中添加：
   - `DEEPSEEK_API_KEY`：`sk-...`
   - （可选）`DEEPSEEK_MODEL`：`deepseek-chat`
4. 重新部署即可上线，首次请求会自动初始化 4 张业务表（`atoms_projects`、`atoms_versions`、`atoms_messages`、`atoms_runs`），无需手动执行迁移脚本。

---

## 已知限制

- 沙箱内置前端依赖白名单限定为 `react`、`react-dom`、`lucide-react` 与 Tailwind CSS，暂不支持动态安装任意 npm 包或自动生成真实云端后端（如 Stripe/Auth）。
- 接口限流在无外部 Redis 时基于 Serverless 实例内存滑动窗口计数。
- 详细的产品取舍、验收追踪与后续迭代优先级见 [SUBMISSION.md](./SUBMISSION.md)。
