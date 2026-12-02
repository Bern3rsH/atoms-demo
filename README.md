# Atoms Demo — 智能体驱动的 Web 应用生成与可视化预览工作台

- **在线可访问链接（免注册）**：https://atoms-demo-bern3rsh.vercel.app/
- **GitHub 源代码链接（Public）**：https://github.com/Bern3rsH/atoms-demo

> **1–3 分钟推荐体验路径**：
> 1. **免注册直达**：打开首页即可直接体验；可点击下方「发现」画廊任意应用缩略图在线预览，或一键「克隆」进入工作台；
> 2. **智能体主流程**：在首页输入自定义需求（如“做一个咖啡冲煮比例计算器”），或开启 `+ → Team Mode` 体验 `Mike → Sarah → Alex` 三角色协同，也可切换 `计划（Plan）` 体验审批门禁，或输入极简模糊词（如 `11`）触发交互式澄清提问卡片；
> 3. **Visual Edit 亮点**：在右侧预览底栏点击 **`选择元素 (Visual Edit)`** → 点选标题或按钮改文案/配色即时预览 → 点 **`Pin 草稿`**（最多 5 条）→ **`统一发送给 Alex`** 真实写回源码并生成新版本；
> 4. **版本回滚与独立发布**：点击顶栏「历史」可恢复（Restore）旧版本或克隆（Remix）为新项目；点击右上角 **`发布`** 生成独立只读公网页 `/p/[slug]`，随后硬刷新页面或在无痕窗口打开，验证 Neon Postgres 云端持久化与线上/草稿态隔离。

---

## 一、实现思路与关键取舍

### 1. 产品解构：还原 Atoms 核心研发闭环，而非“对话套壳”

动手前先实际体验了 [atoms.dev](https://atoms.dev/) 并完整阅读了 [help.atoms.dev](https://help.atoms.dev/en) 官方文档，将 Atoms 最具辨识度的体验提炼为一条可验证的主链路：

```text
用户输入 / Visual Edit 草稿
   │
   ▼  Zod 校验 + IP 滑动窗口限流 (429) + 并发幂等锁 (409)
POST /api/projects/[id]/runs (SSE)
   │
   ▼  AgentRun 显式状态机 (queued → planning/awaiting_approval → executing → validating → completed)
DeepSeek 多步工具循环 ◄──► Tool Registry (list/read/write_file/write_files/delete/validate_build/emit_plan/ask_clarification)
   │                                  │
   │  Tool Receipt (SSE)              ▼ 服务端 sucrase 编译 + 依赖白名单预检 (最多自动重试 2 次)
   ▼                           原子提交 VersionEntity + MessageEntity
StorageAdapter (单一事实源: Vercel Neon Postgres / 本地 JSON 自动回退)
   │
   ▼
Workspace UI (ChatPanel / Sandboxed Preview + Visual Edit / CodePane + Diff / History / /p/[slug])
```

为确保工程质量而非简单 Prompt 拼接，服务端独立建设了 4 层核心边界（即使脱离 LLM API 也可独立单测）：
- **显式状态机**：严格约束 `queued → planning / awaiting_approval → executing → validating → completed / failed / cancelled` 合法转移，支持单项目并发锁（409）、超时自动解锁（90s）与用户主动中断（`AbortController`）；
- **Tool Registry 与 Zod Schema**：注册 `list_files`、`read_file`、`write_file`、`write_files`、`delete_file`、`validate_build`、`emit_plan`、`delegate_brief`、`ask_clarification` 等工具，每步输出结构化执行回执（Tool Receipt）并通过 SSE 实时流式呈现为可折叠 `已处理 N 步` 活动卡；
- **服务端编译预检与自修复**：Alex 写入暂存工作区后，服务端自动运行 `sucrase` 编译与依赖白名单校验；若发现编译错误自动喂回模型最多重试 2 轮，确认零错误后才原子提交新 Version；单次大文件 JSON 截断也会明确回报并引导拆分为 `write_file` 逐文件写入；
- **Human-in-the-Loop 门禁**：`Plan` 模式下锁死文件写操作（`allowMutations = false`），等待用户确认后执行；遇到模糊需求可由 `ask_clarification` 暂停并弹出单选/自定义问题卡片。

### 2. 关键技术取舍

| 决策维度 | 最终选择 | 放弃方案 | 取舍依据 |
| :--- | :--- | :--- | :--- |
| **实时预览沙箱** | 自研 `sucrase` 客户端多文件 TSX 编译器 + 构建期自托管 React 19/Lucide 运行库 + 隔离 `iframe`（不含 `allow-same-origin`） | CodeSandbox Sandpack / 云端 Docker 容器 | 1）不依赖海外远程 Bundler，国内评审打开秒级渲染；2）原生掌控 `postMessage` 桥接，高可靠支撑 **Visual Edit 元素框选与即时样式预览** 及 Console 错误捕获；3）零远程容器冷启动与运维成本。 |
| **数据持久化** | 统一 `StorageAdapter`（生产 **Vercel Neon Serverless Postgres** 自动建表 + 本地开发零配置回退 `.data/atoms-demo.json`） | 纯浏览器 `localStorage` | 满足跨设备、无痕窗口恢复与独立公网发布页 `/p/[slug]` 读取；同时保持本地 clone 后零数据库配置即可运行。 |
| **延展亮点选择** | **Visual Edit（元素点选 + Pin 5 草稿批量写回源码）** + **History（回滚/Remix/消息检索）** + **Publish `/p/[slug]` 隔离发布** + **模糊需求主动澄清卡** | Race Mode 多模型并行 / 自动编排云后端与支付 | 在 6–8 小时预算内，聚焦最能体现 Atoms 差异化产品体验且与核心版本/编译器复用的高 ROI 能力，保证可用性与稳定性。 |
| **模型与安全边界** | 服务端托管 DeepSeek API（`DEEPSEEK_API_KEY` 仅服务端环境变量）+ IP 滑动窗口限流（429）+ 路径穿越与文件体量校验 | 前端透传 Key / 图片多模态上传 | 免注册开箱即用同时守住密钥零泄露与防刷底线；`deepseek-chat` 为纯文本模型，因此刻意不做无法真实识图的图片上传，避免假交互。 |

---

## 二、当前完成程度（哪些做了，哪些没做）

### 1. 已完成功能（全部可在线实测）
- **Atoms 风格首页与发现画廊**：免注册深色 UI，含可折叠侧边栏、最近项目列表、居中 Prompt Composer、`发现 / 项目 / 模板` 三标签 3×2 画廊（内置 6 个真实可交互模板，支持点击预览弹窗与一键克隆 Remix）。
- **多智能体协同与人机交互**：
  - 支持 **Engineer Mode（Alex）** 与 **Team Mode（Mike 拆解 Brief → Sarah 交互规格 → Alex 写码）** 切换及 `@` 提及；
  - 支持 **Build / Plan 双模式**（Plan 审批卡 `Approve / Decline`）；
  - 支持模糊需求触发 **交互式澄清问题卡片**（单选 / 自定义「其他」输入 / `全部跳过` / `确认并继续`）；
  - 全流程 SSE 流式活动卡、Version 里程碑卡、多轮增量迭代与中途停止生成。
- **实时预览与代码工作台**：
  - Preview 支持桌面/移动视口切换、刷新、新标签页打开、Console 日志捕获、以及报错自动弹 **`Issue Report → 一键 Resolve`** 自修复；
  - Code 支持文件树搜索、新建文件、在线编辑保存热更新、**行级 Diff 对比**与**整包 ZIP 导出**。
- **核心延展能力**：
  - **Visual Edit**：开启 `选择元素` 悬停高亮 DOM → 浮动上下文工具条改文案/字号/对齐/文字色/背景色/自然语言要求即时预览 → 支持 **Pin 最多 5 条草稿**统一发送给 Alex 精准写回源码 + 4 套全局 Theme 预设持久化切换；
  - **Project History & Publish**：History 支持 Versions 恢复（Restore）、任意版本克隆（Remix）与 Messages 搜索跳转；`发布` 生成独立公网地址 `/p/[slug]`，与工作区后续草稿修改严格隔离，直至点击 `更新发布`。
- **工程验证**：`tsc --noEmit`、`vitest run`（12/12 领域单元测试全绿，覆盖 Schema、状态机、Tool Registry、截断 JSON 识别、多文件编译器、6 个内置模板编译、限流与持久化回滚/隔离/损坏恢复）、`next build` 均零报错通过；线上 `/api/health` 已验证 `storageMode: "postgres"` 与 `llmConfigured: true`。

### 2. 明确未做项（有意识的范围裁剪）
- **账号、权限与计费**：注册登录、多工作区成员角色（Owner/Admin/Editor/Viewer）、订阅与积分系统（笔试明确无需注册）。
- **高级多模态与并行模式**：`Race Mode` 多模型并行对比、`Deep Research` 深度研究、`Voice` 语音输入、图片/文档附件上传、`Video / Slides / Mobile App` 多输出形态、以及运行中 follow-up 消息队列重排。
- **生成应用的托管云后端与生态连接器**：未做类 Atoms Cloud（为生成的子应用自动开通 Database / Auth / Storage / Email / Jobs）、未做 GitHub / Supabase / Stripe / GA4 / Google Ads OAuth 连接器、自定义域名绑定及云端容器 Terminal；沙箱依赖限定在安全稳定的内置白名单（`react`、`react-dom`、`lucide-react`、Tailwind CSS）。

---

## 三、如果继续投入时间，如何扩展及优先级判断

按 **用户感知价值 × 架构复用度 / 实现风险** 排序：

1. **P0（最高优先）：AST / Search-Replace 精准局部改码工具 + Playwright 回归测试**
   - **价值**：目前增量迭代仍以整文件写回为主，随着项目变大，Token 消耗与延迟会线性上升；引入 `patch_file` 局部补丁工具可将多轮迭代速度提升 2–3 倍并降低大文件截断概率；同时补充覆盖核心用户路径的自动化 E2E 回归，保障持续演进不退化。
2. **P1（核心差异化）：Atoms 标志性 Race Mode（双方案 / 多模型并行竞赛择优）**
   - **价值**：复用现有 `AgentRun` 状态机与 `Version` 快照模型，一次请求并行触发 2 个候选分支并排渲染预览，用户一键采纳胜出方案，显著提升首次生成惊艳度与成功率。
3. **P1（高频实用增强）：多模态参考图上传 + 文本/数据附件（`#FileName`）+ 受控扩展依赖**
   - **价值**：接入支持视觉的多模态模型（如 Gemini / Claude）解锁“上传截图/原型图 1:1 复刻”；支持 `.md / .json / .csv` 文件作为上下文注入对话；并在自托管运行库中按需扩充受控图表库（如 Recharts），强化数据看板类应用生成质量。
4. **P2（生产规模化）：分布式限流（Upstash Redis）+ 轻量云端 KV（Mini Atoms Cloud）**
   - **价值**：将 Serverless 实例内存限流升级为 Redis 分布式配额与防刷保护；并为生成的子应用注入受控的命名空间 KV/存储 API，使生成的应用本身也具备跨会话数据持久化能力，进一步向全栈应用平台演进。

---

## 四、本地运行与验证命令

```bash
git clone https://github.com/Bern3rsH/atoms-demo.git
cd atoms-demo
npm install
cp .env.example .env.local
# 在 .env.local 填入 DEEPSEEK_API_KEY（本地可不填 DATABASE_URL，自动落盘 .data/atoms-demo.json）

npm run dev        # 启动本地开发服务 (http://localhost:3000)
npm run typecheck  # TypeScript 类型检查
npm run test       # 12 项 Vitest 领域单元测试
npm run build      # 构建自托管沙箱运行库 + Next.js 生产构建
```
