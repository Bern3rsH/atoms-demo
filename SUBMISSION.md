# Atoms-Demo 笔试交付说明

> - **在线体验链接（免注册）**：`<部署 Vercel 后填入，例如 https://atoms-demo-xxx.vercel.app>`
> - **GitHub 公开源码链接**：`<推送后填入，例如 https://github.com/xxx/atoms-demo>`

---

## 一、实现思路与关键取舍

### 1.1 对齐真实 Atoms 产品心智，而非“对话套壳”
动手前先实际体验了 `atoms.dev` 并完整阅读了 `help.atoms.dev` 官方文档，提炼出 Atoms 最具辨识度的闭环体验，并在 6–8 小时内围绕主链路做收敛：
- **双模式协同（Engineer vs Team Mode）**：日常轻量迭代默认由工程师 **Alex** 直接执行；复杂需求可开启 **Team Mode**，由 **Mike（Team Leader）** 拆解结构化 Brief → **Sarah（产品与交互设计）** 产出界面规格 → **Alex（工程师）** 写码交付。
- **可观测、可审批、可回溯的工程闭环**：
  - 后端不直接信任模型原始输出，而是建立了独立可单测的 **显式状态机**（`queued → planning/awaiting_approval → executing → validating → completed/failed/cancelled`）、**Zod Schema 校验**、**Tool Registry（工具注册表与结构化执行回执）** 与 **服务端 `validate_build` 编译预检（失败自动喂回错误重试最多 2 次）**。
  - 每次有效变更落盘为一个不可变 `Version` 快照并在对话流生成里程碑卡片；`Plan` 模式提供 Human-in-the-Loop 确认/取消门禁。

### 1.2 关键技术取舍

| 维度 | 最终选型 | 放弃方案 | 取舍理由 |
| :--- | :--- | :--- | :--- |
| **实时预览沙箱** | 自研 `sucrase` 多文件 TSX 编译器 + 自托管 React/Lucide 运行库 + 隔离 `iframe` | CodeSandbox Sandpack / 云端 Docker 容器 | 1）不依赖海外远程 Bundler，国内访问秒开；2）原生掌控 `postMessage` 桥接，丝滑支撑 **Visual Edit 元素点选与即时样式预览** 及 Console 错误捕获；3）零容器运维成本。 |
| **数据持久化** | 统一 `StorageAdapter`（生产 **Vercel Neon Postgres** + 本地 `.data/atoms-demo.json` 自动回退） | 纯浏览器 `localStorage` / 重型 ORM 迁移 | Neon 可在 Vercel Storage 30 秒零新账号开通，自动建表；支持跨设备/无痕窗口访问项目与 `/p/[slug]` 独立发布页；本地开发零配置即可启动。 |
| **核心延展亮点** | **Visual Edit（点选元素 + Pin 最多 5 条草稿批量回写源码）** + **History（回滚/Remix）& Publish `/p/[slug]`** | Race Mode 多模型并行 / 自动生成云后端与 Stripe | 在 6–8 小时预算内，Visual Edit 与版本/发布闭环最能体现 Atoms“从想法到可交付产品”的差异化体验，且与主链路复用同一套编译器和版本模型，稳定性可控。 |
| **安全与防刷** | 服务端托管 `DEEPSEEK_API_KEY` + IP 滑动窗口限流（429）+ 并发幂等锁（409）+ 无 `allow-same-origin` 沙箱 | 前端透传 Key / 开放无限制调用 | 兼顾“免注册开箱即用”与公开链接的密钥/XSS/滥用防护。 |

---

## 二、当前完成程度（做了什么 / 没做什么）

### 2.1 已完成能力与验证状态

| 编号 | 能力项 | 实现位置 | 验证方式与状态 |
| :--- | :--- | :--- | :--- |
| **AC-01** | 免注册 Atoms 深色首页 + 发现/模板画廊（6 个内置可交互应用，支持在线预览与一键 Remix） | `src/app/page.tsx`, `src/components/dashboard/DashboardClient.tsx`, `src/lib/templates/discover-templates.ts` | 模板全量编译单测通过 + 生产构建真实浏览器验证通过 |
| **AC-02** | Alex 单体流式代码生成（SSE、可折叠 `已处理 N 步` 工具回执卡、自动编译预检与自修复重试、Version 里程碑卡） | `src/lib/agent/orchestrator.ts`, `src/lib/agent/tools.ts`, `src/app/api/projects/[id]/runs/route.ts` | 11 项领域单测全绿 + 真实 DeepSeek API 实测生成「咖啡冲煮比例计算器」（4 步工具循环，V1 一次编译渲染通过） |
| **AC-03** | 多轮增量迭代（读取现有文件上下文增量修改并生成 V2/V3...） | `src/lib/agent/orchestrator.ts`, `src/lib/agent/tools.ts` | 真实 DeepSeek API 实测增量迭代产出 V2 且未破坏既有功能 |
| **AC-04** | Preview 工具条（PC/移动视口、刷新、新窗口打开、Console）+ Code（文件搜索、手动编辑热更新、行级 Diff、导出 ZIP） | `src/components/workspace/PreviewPane.tsx`, `CodePane.tsx`, `src/lib/sandbox/compiler.ts` | 编译器单测 + 浏览器实测通过 |
| **AC-05** | 云端/本地双模式单一事实源持久化、跨刷新恢复、超时自动解锁、损坏数据隔离恢复 | `src/lib/db/postgres-adapter.ts`, `file-adapter.ts` | 存储 CRUD/回滚/Remix/发布隔离/损坏恢复单测通过 + 浏览器硬刷新实测通过 |
| **AC-06** | 失败与边界（停止生成 `AbortController`、409 并发幂等锁、429 限流、报错捕获 `Issue Report → Resolve` 一键修复） | `src/lib/agent/state-machine.ts`, `src/lib/security/rate-limit.ts`, `PreviewPane.tsx` | 状态机/限流单测通过 + 运行时错误桥接就绪 |
| **AC-07** | **Visual Edit 亮点**：`选择元素` 悬停高亮 → 上下文编辑栏即时预览 → Pin 最多 5 条草稿统一发送给 Alex 写回源码 + Theme 预设切换 | `src/lib/sandbox/compiler.ts`, `src/components/workspace/PreviewPane.tsx` | 真实 DeepSeek API 实测点选 `<h1>` 改文案与琥珀色并 Pin 发送，Alex 4 步写回 `App.tsx` 产出 V2（`wroteToCode: true`） |
| **AC-08** | **Team Mode（Mike → Sarah → Alex）** 与 **Plan 模式（Human-in-the-Loop 确认/取消卡）** | `src/lib/agent/orchestrator.ts`, `ChatPanel.tsx`, `src/app/api/projects/[id]/plans/[planId]/decline/route.ts` | `allowMutations` 门禁单测 + 状态机单测通过 |
| **AC-09** | **History（Versions 恢复/Remix & Messages 检索）** + **Publish 独立公网页 `/p/[slug]`（与开发态隔离）** | `HistoryDrawer.tsx`, `SharePublishModal.tsx`, `src/app/p/[slug]/page.tsx` | 实测发布 V2 到 `/p/[slug]` 后将工作区 Restore 回 V1 并硬刷新，线上 `/p/[slug]` 仍稳定隔离运行 V2 |
| **AC-10** | 静态检查、单测、生产构建与安全边界 | `vitest.config.ts`, `.env.example`, `README.md` | `npm run typecheck`、`npm run test` (11/11)、`npm run build` 全部零错误通过，0 Next.js Hydration Issue |

### 2.2 明确未做项（有意识的范围裁剪）
- 未实现用户注册/登录与多租户权限体系（笔试明确免注册）。
- 未实现生成应用的真实云端后端/数据库/支付自动部署（聚焦前端可交互应用沙箱闭环）。
- 未实现任意第三方 npm 包在线动态安装（限定安全稳定的内置包白名单 `react` / `react-dom` / `lucide-react` + Tailwind）。
- 未实现语音输入、多模型 Race Mode 并排对比与运行中 follow-up 消息队列重排。

---

## 三、如果继续投入时间，如何扩展与优先级判断

按 **ROI（用户价值 / 工程风险）** 排序：

1. **P0（最优先）：AST 级精准增量 Patch + 端到端 Playwright 回归套件**
   - 将 `write_files` 升级为支持行号/search-replace 局部 Patch 工具，大幅降低大型项目多轮迭代的 Token 消耗与生成耗时；同时补齐覆盖 DeepSeek Mock + 真实浏览器交互的 E2E 回归测试。
2. **P1（高价值差异化）：Atoms 标志性 Race Mode（双模型/双风格并行竞赛择优）**
   - 复用现有 `AgentRun` 状态机与 `Version` 机制，一次发起并行生成 2 个候选分支并排预览，用户一键“采纳胜出版本”，显著提升首次生成惊艳度。
3. **P1（实用工程增强）：多模态参考图上传 + 外部依赖 CDN 扩展白名单**
   - 支持在 Prompt Composer 上传 UI 截图/设计稿作为参考上下文，并按需扩充受控图表库（如 Recharts/Chart.js）以增强数据仪表盘生成能力。
4. **P2（生产规模化）：分布式限流（Upstash Redis）+ WebContainer / 轻后端沙箱**
   - 将单实例内存限流升级为 Redis 分布式限流与配额看板，并在后续探索为生成应用提供轻量 KV 数据持久化能力（类 Atoms Cloud）。
