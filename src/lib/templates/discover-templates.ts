import type { ProjectFileMap } from "@/lib/agent/schemas";

export interface DiscoverTemplate {
  id: string;
  title: string;
  category: string;
  author: string;
  avatarColor: string;
  views: number;
  description: string;
  accentGradient: string;
  promptExample: string;
  themeId: string;
  files: ProjectFileMap;
}

export const DISCOVER_TEMPLATES: DiscoverTemplate[] = [
  {
    id: "tpl-json-diff",
    title: "JSON 结构化对比工具",
    category: "开发工具",
    author: "Atoms Studio",
    avatarColor: "#3b82f6",
    views: 328,
    description: "双栏 JSON 格式化、键级结构 Diff 高亮、A/B 交换与对比历史回放。",
    accentGradient: "from-emerald-500/20 via-slate-900 to-cyan-500/10",
    promptExample: "做一个双栏 JSON 对比工具，支持一键格式化、忽略键顺序、高亮新增/删除/修改字段与历史记录",
    themeId: "atoms-dark",
    files: {
      "styles.css": `body { background: #0d0f13; color: #f4f4f5; }`,
      "utils/diffJson.ts": `export interface DiffRow {
  path: string;
  kind: "added" | "removed" | "changed" | "same";
  left?: string;
  right?: string;
}

function formatVal(val: unknown): string {
  if (val === undefined) return "—";
  return typeof val === "string" ? JSON.stringify(val) : JSON.stringify(val);
}

export function compareObjects(
  a: unknown,
  b: unknown,
  prefix = "",
  ignoreKeyOrder = true
): DiffRow[] {
  const rows: DiffRow[] = [];
  if (
    a &&
    b &&
    typeof a === "object" &&
    typeof b === "object" &&
    !Array.isArray(a) &&
    !Array.isArray(b)
  ) {
    const objA = a as Record<string, unknown>;
    const objB = b as Record<string, unknown>;
    const keySet = new Set([...Object.keys(objA), ...Object.keys(objB)]);
    const keys = ignoreKeyOrder ? Array.from(keySet).sort() : Array.from(keySet);
    for (const k of keys) {
      const nextPath = prefix ? prefix + "." + k : k;
      if (!(k in objA)) {
        rows.push({ path: nextPath, kind: "added", right: formatVal(objB[k]) });
      } else if (!(k in objB)) {
        rows.push({ path: nextPath, kind: "removed", left: formatVal(objA[k]) });
      } else {
        rows.push(...compareObjects(objA[k], objB[k], nextPath, ignoreKeyOrder));
      }
    }
    return rows;
  }

  const leftStr = formatVal(a);
  const rightStr = formatVal(b);
  rows.push({
    path: prefix || "(root)",
    kind: leftStr === rightStr ? "same" : "changed",
    left: leftStr,
    right: rightStr,
  });
  return rows;
}
`,
      "App.tsx": `import React, { useMemo, useState } from "react";
import { ArrowLeftRight, Braces, CheckCircle2, Sparkles, Wand2 } from "lucide-react";
import { compareObjects } from "./utils/diffJson";

const SAMPLE_A = JSON.stringify(
  {
    name: "atoms-api",
    version: "1.4.0",
    private: true,
    author: { name: "Lin", email: "lin@example.com" },
    features: ["auth", "search", "export"],
    limits: { rate: 100, burst: 20 },
    debug: false,
  },
  null,
  2
);

const SAMPLE_B = JSON.stringify(
  {
    name: "atoms-api",
    version: "1.5.0",
    private: true,
    author: { name: "Lin", email: "lin@atoms.dev" },
    features: ["auth", "search", "export", "webhooks"],
    limits: { rate: 250, burst: 20 },
    region: "ap-east-1",
  },
  null,
  2
);

export default function App() {
  const [leftText, setLeftText] = useState(SAMPLE_A);
  const [rightText, setRightText] = useState(SAMPLE_B);
  const [ignoreOrder, setIgnoreOrder] = useState(true);
  const [onlyDiffs, setOnlyDiffs] = useState(false);

  const parsed = useMemo(() => {
    try {
      const a = JSON.parse(leftText);
      const b = JSON.parse(rightText);
      const rows = compareObjects(a, b, "", ignoreOrder);
      return { ok: true as const, rows };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : "JSON 语法错误" };
    }
  }, [leftText, rightText, ignoreOrder]);

  const formatBoth = () => {
    try {
      setLeftText(JSON.stringify(JSON.parse(leftText), null, 2));
      setRightText(JSON.stringify(JSON.parse(rightText), null, 2));
    } catch {}
  };

  const swap = () => {
    setLeftText(rightText);
    setRightText(leftText);
  };

  const visibleRows = parsed.ok
    ? parsed.rows.filter((r) => (!onlyDiffs ? true : r.kind !== "same"))
    : [];

  const stats = parsed.ok
    ? {
        added: parsed.rows.filter((r) => r.kind === "added").length,
        removed: parsed.rows.filter((r) => r.kind === "removed").length,
        changed: parsed.rows.filter((r) => r.kind === "changed").length,
      }
    : { added: 0, removed: 0, changed: 0 };

  return (
    <div className="min-h-screen bg-[#0d0f13] text-zinc-100 p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-lime-400/15 border border-lime-400/30 flex items-center justify-center text-lime-300">
              <Braces className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">JSONDIFF Studio</h1>
              <p className="text-xs text-zinc-400">结构化对比 · 字段高亮 · 一键格式化</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={formatBoth}
              className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium flex items-center gap-1.5 transition"
            >
              <Wand2 className="w-3.5 h-3.5 text-lime-300" />
              格式化
            </button>
            <button
              onClick={swap}
              className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium flex items-center gap-1.5 transition"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              交换 A/B
            </button>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 overflow-hidden">
            <div className="px-3.5 py-2 border-b border-zinc-800 text-xs font-medium text-zinc-400">
              原始 · JSON A
            </div>
            <textarea
              value={leftText}
              onChange={(e) => setLeftText(e.target.value)}
              spellCheck={false}
              className="w-full h-56 bg-transparent p-3.5 font-mono text-xs text-zinc-200 focus:outline-none resize-none"
            />
          </div>
          <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 overflow-hidden">
            <div className="px-3.5 py-2 border-b border-zinc-800 text-xs font-medium text-zinc-400">
              目标 · JSON B
            </div>
            <textarea
              value={rightText}
              onChange={(e) => setRightText(e.target.value)}
              spellCheck={false}
              className="w-full h-56 bg-transparent p-3.5 font-mono text-xs text-zinc-200 focus:outline-none resize-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-900/80 border border-zinc-800 rounded-xl px-4 py-3">
          <div className="flex items-center gap-4 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={ignoreOrder}
                onChange={(e) => setIgnoreOrder(e.target.checked)}
                className="accent-lime-400"
              />
              忽略键顺序
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyDiffs}
                onChange={(e) => setOnlyDiffs(e.target.checked)}
                className="accent-lime-400"
              />
              仅看差异项
            </label>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="text-emerald-400">+{stats.added} 新增</span>
            <span className="text-rose-400">-{stats.removed} 删除</span>
            <span className="text-amber-300">~{stats.changed} 修改</span>
          </div>
        </div>

        <section className="rounded-xl bg-zinc-900/90 border border-zinc-800 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-zinc-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-lime-300" />
              结构化对比结果
            </span>
            {parsed.ok && stats.added + stats.removed + stats.changed === 0 && (
              <span className="text-xs text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> 完全一致
              </span>
            )}
          </div>
          {!parsed.ok ? (
            <div className="p-4 text-xs text-rose-400 font-mono">解析失败：{parsed.error}</div>
          ) : (
            <div className="divide-y divide-zinc-800/80">
              {visibleRows.map((row) => (
                <div
                  key={row.path}
                  className={
                    "grid grid-cols-12 gap-2 px-4 py-2.5 text-xs font-mono items-center " +
                    (row.kind === "added"
                      ? "bg-emerald-500/10"
                      : row.kind === "removed"
                        ? "bg-rose-500/10"
                        : row.kind === "changed"
                          ? "bg-amber-500/10"
                          : "")
                  }
                >
                  <div className="col-span-4 text-zinc-200 truncate">{row.path}</div>
                  <div className="col-span-4 text-zinc-400 truncate">{row.left ?? "—"}</div>
                  <div className="col-span-4 text-zinc-100 truncate">{row.right ?? "—"}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
`,
    },
  },
  {
    id: "tpl-ledger-flow",
    title: "LedgerFlow 个人记账仪表盘",
    category: "效率工具",
    author: "Sarah · Product",
    avatarColor: "#10b981",
    views: 214,
    description: "支持收支录入、分类筛选、月度预算进度监控与动态统计卡片。",
    accentGradient: "from-blue-500/20 via-zinc-900 to-indigo-500/10",
    promptExample: "做一个个人月度收支记账应用，支持分类筛选、预算进度条、快速记一笔与汇总统计",
    themeId: "atoms-dark",
    files: {
      "styles.css": `body { background: #0f1117; color: #f4f4f5; }`,
      "App.tsx": `import React, { useMemo, useState } from "react";
import { Plus, Trash2, TrendingDown, TrendingUp, Wallet } from "lucide-react";

interface Entry {
  id: string;
  title: string;
  category: string;
  type: "expense" | "income";
  amount: number;
  date: string;
}

const CATEGORIES = ["餐饮", "交通", "订阅", "住房", "薪资", "其他"];

const INITIAL_ENTRIES: Entry[] = [
  { id: "1", title: "12月薪资入账", category: "薪资", type: "income", amount: 18500, date: "12-01" },
  { id: "2", title: "公寓月租", category: "住房", type: "expense", amount: 4600, date: "12-01" },
  { id: "3", title: "手冲咖啡与简餐", category: "餐饮", type: "expense", amount: 78, date: "12-02" },
  { id: "4", title: "AI 开发工具订阅", category: "订阅", type: "expense", amount: 145, date: "12-02" },
  { id: "5", title: "地铁与打车通勤", category: "交通", type: "expense", amount: 64, date: "12-02" },
];

export default function App() {
  const [entries, setEntries] = useState<Entry[]>(INITIAL_ENTRIES);
  const [filterCat, setFilterCat] = useState("全部");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("餐饮");
  const [type, setType] = useState<"expense" | "income">("expense");
  const monthlyBudget = 8000;

  const stats = useMemo(() => {
    const income = entries.filter((e) => e.type === "income").reduce((s, e) => s + e.amount, 0);
    const expense = entries.filter((e) => e.type === "expense").reduce((s, e) => s + e.amount, 0);
    return { income, expense, balance: income - expense };
  }, [entries]);

  const filtered = entries.filter((e) => filterCat === "全部" || e.category === filterCat);
  const budgetPct = Math.min(100, Math.round((stats.expense / monthlyBudget) * 100));

  const addEntry = (ev: React.FormEvent) => {
    ev.preventDefault();
    const num = Number(amount);
    if (!title.trim() || !num || num <= 0) return;
    setEntries((prev) => [
      {
        id: String(Date.now()),
        title: title.trim(),
        category,
        type,
        amount: num,
        date: "今天",
      },
      ...prev,
    ]);
    setTitle("");
    setAmount("");
  };

  return (
    <div className="min-h-screen bg-[#0f1117] text-zinc-100 p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">LedgerFlow 记账台</h1>
            <p className="text-sm text-zinc-400 mt-0.5">轻量化个人收支与月度预算追踪</p>
          </div>
          <div className="px-3 py-1.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-300 text-xs font-medium">
            本月预算 ¥{monthlyBudget.toLocaleString()}
          </div>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>净结余</span>
              <Wallet className="w-4 h-4 text-blue-400" />
            </div>
            <div className="text-2xl font-bold mt-2">¥{stats.balance.toLocaleString()}</div>
          </div>
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>本月收入</span>
              <TrendingUp className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-2xl font-bold text-emerald-400 mt-2">+¥{stats.income.toLocaleString()}</div>
          </div>
          <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>本月支出（预算 {budgetPct}%）</span>
              <TrendingDown className="w-4 h-4 text-rose-400" />
            </div>
            <div className="text-2xl font-bold text-rose-400 mt-2">-¥{stats.expense.toLocaleString()}</div>
            <div className="w-full h-1.5 bg-zinc-800 rounded-full mt-3 overflow-hidden">
              <div className="h-full bg-blue-500 rounded-full transition-all" style={{ width: budgetPct + "%" }} />
            </div>
          </div>
        </div>

        <form onSubmit={addEntry} className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 grid grid-cols-1 sm:grid-cols-12 gap-3">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="消费或收入说明，如：团队午餐"
            className="sm:col-span-4 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
          />
          <input
            type="number"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="金额 (¥)"
            className="sm:col-span-2 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="sm:col-span-2 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
          >
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as "expense" | "income")}
            className="sm:col-span-2 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
          >
            <option value="expense">支出</option>
            <option value="income">收入</option>
          </select>
          <button
            type="submit"
            className="sm:col-span-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium flex items-center justify-center gap-1 py-2 transition"
          >
            <Plus className="w-4 h-4" /> 记一笔
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          {["全部", ...CATEGORIES].map((cat) => (
            <button
              key={cat}
              onClick={() => setFilterCat(cat)}
              className={
                "px-3 py-1 rounded-full text-xs font-medium transition " +
                (filterCat === cat
                  ? "bg-blue-600 text-white"
                  : "bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-100")
              }
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800/80">
          {filtered.map((item) => (
            <div key={item.id} className="px-4 py-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium">{item.title}</div>
                <div className="text-xs text-zinc-500 mt-0.5">{item.category} · {item.date}</div>
              </div>
              <div className="flex items-center gap-3">
                <span className={item.type === "income" ? "text-emerald-400 font-semibold" : "text-zinc-100 font-semibold"}>
                  {item.type === "income" ? "+" : "-"}¥{item.amount.toLocaleString()}
                </span>
                <button
                  onClick={() => setEntries((prev) => prev.filter((x) => x.id !== item.id))}
                  className="text-zinc-500 hover:text-rose-400 transition"
                  aria-label="删除"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
`,
    },
  },
  {
    id: "tpl-pulsecast",
    title: "PulseCast AI 播客官网",
    category: "产品落地页",
    author: "Mike · Team Lead",
    avatarColor: "#8b5cf6",
    views: 492,
    description: "现代深色 SaaS 落地页，含实时波形试听、年付/月付定价切换与交互 FAQ。",
    accentGradient: "from-violet-500/20 via-zinc-900 to-fuchsia-500/10",
    promptExample: "做一个 AI 播客剪辑工具的官网落地页，包含交互式试听播放器、月/年付定价表和常见问题",
    themeId: "aurora-violet",
    files: {
      "styles.css": `body { background: #0c0a1a; color: #f5f3ff; }`,
      "App.tsx": `import React, { useState } from "react";
import { Check, ChevronDown, Mic, Pause, Play, Sparkles, Zap } from "lucide-react";

const FAQS = [
  { q: "支持中文和英文混合播客自动降噪与剪辑吗？", a: "支持中英双语口癖识别、静音片段自动裁剪与章节时间戳一键生成。" },
  { q: "导出的音频支持哪些平台规格？", a: "内置小宇宙、Apple Podcasts 与 Spotify 响度标准（-16 LUFS）一键母带处理。" },
  { q: "团队成员可以共享项目与审听批注吗？", a: "Pro 与 Studio 方案支持无限审听链接及时间轴精准评论。" },
];

export default function App() {
  const [playing, setPlaying] = useState(false);
  const [annual, setAnnual] = useState(true);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-[#0c0a1a] text-violet-50">
      <nav className="max-w-5xl mx-auto px-6 py-5 flex items-center justify-between border-b border-violet-500/15">
        <div className="flex items-center gap-2 font-bold text-lg">
          <Mic className="w-5 h-5 text-violet-400" />
          PulseCast
        </div>
        <div className="flex items-center gap-5 text-xs text-violet-200/70">
          <span>功能</span>
          <span>定价</span>
          <span>FAQ</span>
          <button className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-medium transition">
            免费试用
          </button>
        </div>
      </nav>

      <section className="max-w-5xl mx-auto px-6 py-14 text-center space-y-6">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/15 border border-violet-400/30 text-violet-300 text-xs">
          <Sparkles className="w-3.5 h-3.5" /> AI 驱动的一站式播客制作工作室
        </div>
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-tight">
          像编辑文档一样，<br />在 3 分钟内精剪一期播客
        </h1>
        <p className="text-sm sm:text-base text-violet-200/70 max-w-xl mx-auto">
          自动去除气口与口癖、智能生成高光短视频切片与 Show Notes，让创作者专注表达本身。
        </p>

        <div className="max-w-lg mx-auto rounded-2xl bg-violet-950/50 border border-violet-500/25 p-4 flex items-center gap-4 text-left">
          <button
            onClick={() => setPlaying((p) => !p)}
            className="w-11 h-11 rounded-full bg-violet-600 hover:bg-violet-500 flex items-center justify-center shrink-0 transition"
          >
            {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
          </button>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-medium text-violet-100">EP.42 AI 原生产品设计复盘（降噪对比试听）</div>
            <div className="flex items-end gap-1 h-6 mt-2">
              {[35, 65, 90, 50, 80, 40, 95, 60, 45, 85, 70, 55, 90, 40, 75, 60, 30, 80].map((h, i) => (
                <div
                  key={i}
                  className={"flex-1 rounded-full transition-all " + (playing ? "bg-violet-400 animate-pulse" : "bg-violet-500/40")}
                  style={{ height: h + "%" }}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="max-w-5xl mx-auto px-6 py-10 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h2 className="text-xl font-semibold">透明定价</h2>
          <div className="inline-flex items-center rounded-full bg-violet-950/70 border border-violet-500/25 p-1 text-xs">
            <button
              onClick={() => setAnnual(false)}
              className={"px-3 py-1 rounded-full transition " + (!annual ? "bg-violet-600 text-white" : "text-violet-300")}
            >
              月付
            </button>
            <button
              onClick={() => setAnnual(true)}
              className={"px-3 py-1 rounded-full transition " + (annual ? "bg-violet-600 text-white" : "text-violet-300")}
            >
              年付立省 25%
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[
            { name: "Creator 创作者", price: annual ? 49 : 68, perks: ["每月 10 小时 AI 精剪", "自动口癖与静音删除", "Show Notes 与章节生成"] },
            { name: "Studio 工作室", price: annual ? 129 : 169, highlight: true, perks: ["每月 40 小时 AI 精剪", "多轨人声增强与母带响度", "自动剪辑高光短视频", "团队协作批注链接"] },
          ].map((plan) => (
            <div
              key={plan.name}
              className={
                "rounded-2xl p-6 border space-y-4 " +
                (plan.highlight
                  ? "bg-violet-900/35 border-violet-400/50"
                  : "bg-violet-950/40 border-violet-500/20")
              }
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold">{plan.name}</span>
                {plan.highlight && (
                  <span className="px-2 py-0.5 rounded-full bg-violet-500/25 text-violet-200 text-xs flex items-center gap-1">
                    <Zap className="w-3 h-3" /> 推荐
                  </span>
                )}
              </div>
              <div className="text-3xl font-bold">¥{plan.price}<span className="text-xs font-normal text-violet-300">/月</span></div>
              <ul className="space-y-2 text-xs text-violet-200/85">
                {plan.perks.map((p) => (
                  <li key={p} className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-violet-400" /> {p}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="max-w-5xl mx-auto px-6 py-10 space-y-3">
        <h2 className="text-xl font-semibold mb-4">常见问题</h2>
        {FAQS.map((f, idx) => (
          <div key={f.q} className="rounded-xl bg-violet-950/40 border border-violet-500/20">
            <button
              onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
              className="w-full px-4 py-3.5 text-left text-sm font-medium flex items-center justify-between"
            >
              {f.q}
              <ChevronDown className={"w-4 h-4 transition " + (openFaq === idx ? "rotate-180" : "")} />
            </button>
            {openFaq === idx && <div className="px-4 pb-4 text-xs text-violet-200/75 leading-relaxed">{f.a}</div>}
          </div>
        ))}
      </section>
    </div>
  );
}
`,
    },
  },
  {
    id: "tpl-focus-atom",
    title: "FocusAtom 专注番茄看板",
    category: "效率工具",
    author: "Alex · Engineer",
    avatarColor: "#f59e0b",
    views: 176,
    description: "极简深度工作计时器，支持番茄钟倒计时、模式切换与今日任务清单。",
    accentGradient: "from-amber-500/20 via-zinc-900 to-orange-500/10",
    promptExample: "做一个深色专注番茄钟应用，含 25 分钟专注/5 分钟休息倒计时与右侧今日待办任务清单",
    themeId: "atoms-dark",
    files: {
      "styles.css": `body { background: #101114; color: #f4f4f5; }`,
      "App.tsx": `import React, { useEffect, useState } from "react";
import { CheckCircle2, Circle, Pause, Play, Plus, RotateCcw } from "lucide-react";

interface Task {
  id: string;
  text: string;
  done: boolean;
}

const MODES = [
  { id: "focus", label: "深度专注", minutes: 25 },
  { id: "short", label: "短休息", minutes: 5 },
  { id: "long", label: "长休息", minutes: 15 },
];

export default function App() {
  const [modeId, setModeId] = useState("focus");
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [sessionsDone, setSessionsDone] = useState(2);
  const [tasks, setTasks] = useState<Task[]>([
    { id: "t1", text: "完成 Atoms Demo 核心闭环设计", done: true },
    { id: "t2", text: "调试 Visual Edit 点选编辑交互", done: false },
    { id: "t3", text: "跑通自动化测试并部署 Vercel", done: false },
  ]);
  const [input, setInput] = useState("");

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          setRunning(false);
          if (modeId === "focus") setSessionsDone((c) => c + 1);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [running, modeId]);

  const switchMode = (id: string, minutes: number) => {
    setModeId(id);
    setRunning(false);
    setSecondsLeft(minutes * 60);
  };

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  const addTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    setTasks((prev) => [...prev, { id: String(Date.now()), text: input.trim(), done: false }]);
    setInput("");
  };

  return (
    <div className="min-h-screen bg-[#101114] text-zinc-100 p-6 flex items-center justify-center">
      <div className="max-w-3xl w-full grid grid-cols-1 md:grid-cols-12 gap-5">
        <div className="md:col-span-6 rounded-2xl bg-zinc-900 border border-zinc-800 p-6 flex flex-col items-center justify-between space-y-6">
          <div className="flex gap-1.5 bg-zinc-950 p-1 rounded-xl border border-zinc-800">
            {MODES.map((m) => (
              <button
                key={m.id}
                onClick={() => switchMode(m.id, m.minutes)}
                className={
                  "px-3 py-1.5 rounded-lg text-xs font-medium transition " +
                  (modeId === m.id ? "bg-amber-500 text-zinc-950" : "text-zinc-400 hover:text-zinc-200")
                }
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="text-6xl font-mono font-bold tracking-wider text-amber-400">
            {mm}:{ss}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setRunning((r) => !r)}
              className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm flex items-center gap-2 transition"
            >
              {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {running ? "暂停" : "开始专注"}
            </button>
            <button
              onClick={() => {
                const curr = MODES.find((m) => m.id === modeId) ?? MODES[0];
                switchMode(curr.id, curr.minutes);
              }}
              className="p-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition"
              aria-label="重置"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          <div className="text-xs text-zinc-400">今日已完成 <span className="text-amber-300 font-semibold">{sessionsDone}</span> 个专注周期</div>
        </div>

        <div className="md:col-span-6 rounded-2xl bg-zinc-900 border border-zinc-800 p-5 flex flex-col">
          <h2 className="text-sm font-semibold mb-3">今日专注清单</h2>
          <form onSubmit={addTask} className="flex gap-2 mb-4">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="新增一项专注目标..."
              className="flex-1 rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
            />
            <button type="submit" className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs">
              <Plus className="w-4 h-4" />
            </button>
          </form>
          <div className="space-y-2 flex-1">
            {tasks.map((t) => (
              <button
                key={t.id}
                onClick={() =>
                  setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))
                }
                className="w-full text-left px-3 py-2.5 rounded-xl bg-zinc-950/70 border border-zinc-800/80 hover:border-zinc-700 flex items-center gap-2.5 text-xs transition"
              >
                {t.done ? (
                  <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-zinc-600 shrink-0" />
                )}
                <span className={t.done ? "line-through text-zinc-500" : "text-zinc-200"}>{t.text}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
`,
    },
  },
  {
    id: "tpl-live-poll",
    title: "实时团队投票决策器",
    category: "团队协作",
    author: "Lin · Design",
    avatarColor: "#ec4899",
    views: 263,
    description: "暖白杂志风极简投票应用，支持新增候选项、一键投票、实时占比条与票数排行。",
    accentGradient: "from-amber-200/20 via-stone-900 to-rose-300/10",
    promptExample: "做一个暖白杂志风格的团队投票器，支持自定义新增选项、点击投票实时计算百分比与重置",
    themeId: "editorial-ivory",
    files: {
      "styles.css": `body { background: #f8f5ef; color: #1c1917; }`,
      "App.tsx": `import React, { useState } from "react";
import { Check, Plus, RotateCcw, Trophy } from "lucide-react";

interface OptionItem {
  id: string;
  label: string;
  votes: number;
}

const INITIAL_OPTIONS: OptionItem[] = [
  { id: "o1", label: "Visual Edit 元素点选编辑", votes: 18 },
  { id: "o2", label: "Team Mode 多智能体协同", votes: 14 },
  { id: "o3", label: "一键 Publish 独立公网页", votes: 11 },
];

export default function App() {
  const [options, setOptions] = useState<OptionItem[]>(INITIAL_OPTIONS);
  const [votedId, setVotedId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const total = options.reduce((sum, o) => sum + o.votes, 0);
  const topVotes = Math.max(...options.map((o) => o.votes), 1);

  const vote = (id: string) => {
    setOptions((prev) => prev.map((o) => (o.id === id ? { ...o, votes: o.votes + 1 } : o)));
    setVotedId(id);
  };

  const addOption = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    setOptions((prev) => [...prev, { id: String(Date.now()), label: draft.trim(), votes: 1 }]);
    setDraft("");
  };

  return (
    <div className="min-h-screen bg-[#f8f5ef] text-stone-900 p-6 sm:p-10">
      <div className="max-w-2xl mx-auto space-y-6">
        <header className="flex items-start justify-between gap-4 border-b border-stone-300 pb-5">
          <div>
            <span className="text-[11px] uppercase tracking-widest text-stone-500 font-medium">
              TEAM DECISION POLL
            </span>
            <h1 className="text-3xl font-bold tracking-tight mt-1">下个版本最想优先上线哪项能力？</h1>
            <p className="text-xs text-stone-500 mt-1">累计有效投票 {total} 票 · 实时更新排名</p>
          </div>
          <button
            onClick={() => {
              setOptions(INITIAL_OPTIONS);
              setVotedId(null);
            }}
            className="px-3 py-1.5 rounded-lg bg-white border border-stone-300 text-xs text-stone-600 hover:text-stone-900 flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" /> 重置
          </button>
        </header>

        <div className="space-y-3">
          {options.map((item) => {
            const pct = total > 0 ? Math.round((item.votes / total) * 100) : 0;
            const isLeader = item.votes === topVotes && total > 0;
            return (
              <button
                key={item.id}
                onClick={() => vote(item.id)}
                className="w-full text-left rounded-2xl bg-white border border-stone-200 hover:border-stone-400 p-4 shadow-sm transition space-y-2.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 font-medium text-sm">
                    {votedId === item.id && <Check className="w-4 h-4 text-emerald-600" />}
                    <span>{item.label}</span>
                    {isLeader && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                        <Trophy className="w-3 h-3" /> 领先
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-mono text-stone-600">
                    {item.votes} 票 · {pct}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-stone-900 transition-all duration-300"
                    style={{ width: pct + "%" }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        <form onSubmit={addOption} className="flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="添加新的候选提案..."
            className="flex-1 rounded-xl bg-white border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-stone-900"
          />
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-sm font-medium flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> 添加选项
          </button>
        </form>
      </div>
    </div>
  );
}
`,
    },
  },
  {
    id: "tpl-creator-portfolio",
    title: "创意开发者个人作品集",
    category: "个人主页",
    author: "Chen · Creative",
    avatarColor: "#06b6d4",
    views: 389,
    description: "暗黑编辑部视觉风格作品集，含项目标签筛选、作品详情弹窗与联系卡片。",
    accentGradient: "from-cyan-500/20 via-zinc-900 to-blue-600/15",
    promptExample: "做一个暗黑极简编辑风的创意开发者个人作品集，包含标签筛选、作品预览卡片与快速联系区",
    themeId: "atoms-dark",
    files: {
      "styles.css": `body { background: #0a0b0e; color: #f4f4f5; }`,
      "App.tsx": `import React, { useState } from "react";
import { ArrowUpRight, Mail, Sparkles } from "lucide-react";

const WORKS = [
  { id: "w1", title: "Spatial Canvas OS", tag: "AI 工具", year: "2026", summary: "浏览器端多智能体画布工作台，支持实时协作与组件拼装。" },
  { id: "w2", title: "Kinetix Shader Lab", tag: "交互视觉", year: "2026", summary: "面向设计师的实时光线与参数化排版实验平台。" },
  { id: "w3", title: "PulseMetrics Cloud", tag: "数据产品", year: "2025", summary: "毫秒级前端性能可观测性与 Core Web Vitals 诊断面板。" },
  { id: "w4", title: "MonoNote Studio", tag: "AI 工具", year: "2025", summary: "本地优先的双链知识库与语音纪要提炼工作空间。" },
];

export default function App() {
  const [tag, setTag] = useState("全部");
  const [copied, setCopied] = useState(false);

  const visible = WORKS.filter((w) => tag === "全部" || w.tag === tag);

  return (
    <div className="min-h-screen bg-[#0a0b0e] text-zinc-100 p-6 sm:p-10">
      <div className="max-w-4xl mx-auto space-y-10">
        <header className="space-y-4 border-b border-zinc-800 pb-8">
          <div className="inline-flex items-center gap-1.5 text-xs text-cyan-300 font-mono">
            <Sparkles className="w-3.5 h-3.5" /> CREATIVE TECHNOLOGIST · SHANGHAI
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-tight">
            BUILDING INTERACTIVE<br />WORLDS IN THE BROWSER.
          </h1>
          <p className="text-sm text-zinc-400 max-w-xl leading-relaxed">
            专注 AI 原生产品界面、浏览器端实时渲染工具与设计工程化，让复杂软件像纸笔一样直觉顺手。
          </p>
        </header>

        <section className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h2 className="text-xs font-mono uppercase tracking-widest text-zinc-400">Selected Works</h2>
            <div className="flex gap-1.5">
              {["全部", "AI 工具", "交互视觉", "数据产品"].map((t) => (
                <button
                  key={t}
                  onClick={() => setTag(t)}
                  className={
                    "px-3 py-1 rounded-full text-xs transition " +
                    (tag === t ? "bg-cyan-400 text-zinc-950 font-semibold" : "bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white")
                  }
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {visible.map((w) => (
              <div
                key={w.id}
                className="group rounded-2xl bg-zinc-900/80 border border-zinc-800 hover:border-cyan-400/50 p-5 space-y-3 transition"
              >
                <div className="flex items-center justify-between text-[11px] text-zinc-500 font-mono">
                  <span>{w.tag}</span>
                  <span>{w.year}</span>
                </div>
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold text-white group-hover:text-cyan-300 transition">{w.title}</h3>
                  <ArrowUpRight className="w-4 h-4 text-zinc-500 group-hover:text-cyan-300 transition" />
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">{w.summary}</p>
              </div>
            ))}
          </div>
        </section>

        <footer className="rounded-2xl bg-zinc-900 border border-zinc-800 p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold">有合作想法或产品原型需求？</div>
            <div className="text-xs text-zinc-400 mt-0.5">hello@creative-studio.dev</div>
          </div>
          <button
            onClick={() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
            className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Mail className="w-3.5 h-3.5" />
            {copied ? "已复制邮箱" : "复制联系邮箱"}
          </button>
        </footer>
      </div>
    </div>
  );
}
`,
    },
  },
];

export function getDiscoverTemplateById(id: string): DiscoverTemplate | undefined {
  return DISCOVER_TEMPLATES.find((t) => t.id === id);
}
