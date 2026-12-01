"use client";

import React from "react";

export function TemplateThumbnail({ templateId }: { templateId: string }) {
  switch (templateId) {
    case "tpl-json-diff":
      return (
        <div className="w-full h-full bg-[#0d1015] p-3 flex flex-col justify-between text-[8px] font-mono select-none">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-1.5">
            <div className="flex items-center gap-1.5">
              <span className="px-1 py-0.5 rounded bg-lime-400/20 text-lime-300 font-bold">{"{}"}</span>
              <span className="text-zinc-200 font-semibold text-[9px]">JSONDIFF</span>
            </div>
            <div className="flex gap-1">
              <span className="px-1.5 py-0.5 rounded bg-lime-400 text-zinc-950 font-bold">对比</span>
              <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">交换</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5 my-1.5 flex-1">
            <div className="rounded bg-zinc-900/90 border border-zinc-800 p-1.5 text-zinc-400 leading-[1.35] overflow-hidden">
              <div>{"{"}</div>
              <div className="pl-1.5">&quot;version&quot;: &quot;1.4.0&quot;,</div>
              <div className="pl-1.5 text-rose-400 bg-rose-500/10">&quot;debug&quot;: false</div>
              <div>{"}"}</div>
            </div>
            <div className="rounded bg-zinc-900/90 border border-zinc-800 p-1.5 text-zinc-300 leading-[1.35] overflow-hidden">
              <div>{"{"}</div>
              <div className="pl-1.5 text-amber-300 bg-amber-500/10">&quot;version&quot;: &quot;1.5.0&quot;,</div>
              <div className="pl-1.5 text-emerald-400 bg-emerald-500/10">&quot;region&quot;: &quot;ap-east&quot;</div>
              <div>{"}"}</div>
            </div>
          </div>
          <div className="flex items-center justify-between rounded bg-zinc-900 border border-zinc-800 px-2 py-1 text-[7px]">
            <span className="text-emerald-400">+1 新增</span>
            <span className="text-rose-400">-1 删除</span>
            <span className="text-amber-300">~4 修改</span>
          </div>
        </div>
      );

    case "tpl-ledger-flow":
      return (
        <div className="w-full h-full bg-[#0f1219] p-3 flex flex-col justify-between select-none">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-white">LedgerFlow</span>
            <span className="text-[7px] px-1.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300">预算 61%</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 my-1.5">
            <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-1.5">
              <div className="text-[7px] text-zinc-500">净结余</div>
              <div className="text-[10px] font-bold text-white mt-0.5">¥13.6k</div>
            </div>
            <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-1.5">
              <div className="text-[7px] text-zinc-500">收入</div>
              <div className="text-[10px] font-bold text-emerald-400 mt-0.5">+18.5k</div>
            </div>
            <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-1.5">
              <div className="text-[7px] text-zinc-500">支出</div>
              <div className="text-[10px] font-bold text-rose-400 mt-0.5">-4.8k</div>
            </div>
          </div>
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
              <div className="h-full w-3/5 rounded-full bg-blue-500" />
            </div>
            <div className="rounded-lg bg-zinc-900/90 border border-zinc-800 px-2 py-1 flex justify-between text-[8px]">
              <span className="text-zinc-300">AI 工具订阅</span>
              <span className="text-zinc-100 font-semibold">-¥145</span>
            </div>
            <div className="rounded-lg bg-zinc-900/90 border border-zinc-800 px-2 py-1 flex justify-between text-[8px]">
              <span className="text-zinc-300">手冲咖啡与简餐</span>
              <span className="text-zinc-100 font-semibold">-¥78</span>
            </div>
          </div>
        </div>
      );

    case "tpl-pulsecast":
      return (
        <div className="w-full h-full bg-gradient-to-br from-[#120d26] via-[#0c0a1a] to-[#1d1138] p-3 flex flex-col justify-between select-none">
          <div className="flex items-center justify-between text-[8px] text-violet-200/80">
            <span className="font-bold text-white">PulseCast</span>
            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[7px]">免费试用</span>
          </div>
          <div className="text-center space-y-1 my-1">
            <div className="text-[11px] font-bold text-white leading-tight">
              3 分钟精剪一期播客
            </div>
            <div className="text-[7px] text-violet-300/70">AI 降噪 · 自动章节 · 高光切片</div>
          </div>
          <div className="rounded-lg bg-violet-950/70 border border-violet-500/30 p-2 flex items-center gap-2">
            <div className="w-5 h-5 rounded-full bg-violet-500 flex items-center justify-center text-[8px] text-white shrink-0">
              ▶
            </div>
            <div className="flex-1 flex items-end gap-[2px] h-4">
              {[35, 70, 95, 50, 85, 45, 90, 65, 40, 80, 75, 55, 95, 50, 70, 60].map((h, i) => (
                <div
                  key={i}
                  className="flex-1 rounded-full bg-violet-400/80"
                  style={{ height: `${h}%` }}
                />
              ))}
            </div>
          </div>
        </div>
      );

    case "tpl-focus-atom":
      return (
        <div className="w-full h-full bg-[#111216] p-3 grid grid-cols-12 gap-2 select-none">
          <div className="col-span-6 rounded-xl bg-zinc-900 border border-zinc-800 p-2 flex flex-col items-center justify-between">
            <div className="px-1.5 py-0.5 rounded bg-amber-500 text-zinc-950 text-[7px] font-bold">
              深度专注
            </div>
            <div className="text-xl font-mono font-bold text-amber-400 tracking-wider">25:00</div>
            <div className="px-2.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[7px]">
              开始专注
            </div>
          </div>
          <div className="col-span-6 rounded-xl bg-zinc-900 border border-zinc-800 p-2 flex flex-col justify-between">
            <div className="text-[8px] font-semibold text-zinc-200">今日专注清单</div>
            <div className="space-y-1 text-[7px]">
              <div className="rounded bg-zinc-950 px-1.5 py-1 text-zinc-500 line-through">✓ 核心闭环设计</div>
              <div className="rounded bg-zinc-950 px-1.5 py-1 text-zinc-200">○ Visual Edit 联调</div>
              <div className="rounded bg-zinc-950 px-1.5 py-1 text-zinc-200">○ 部署 Vercel</div>
            </div>
          </div>
        </div>
      );

    case "tpl-live-poll":
      return (
        <div className="w-full h-full bg-[#f7f3eb] text-stone-900 p-3 flex flex-col justify-between select-none">
          <div>
            <div className="text-[7px] tracking-widest uppercase text-stone-500">TEAM POLL</div>
            <div className="text-[11px] font-bold leading-snug mt-0.5">下个版本优先上线哪项？</div>
          </div>
          <div className="space-y-1.5">
            {[
              { name: "Visual Edit 点选微调", pct: "42%" },
              { name: "Team Mode 多角色", pct: "33%" },
              { name: "独立 Publish 发布页", pct: "25%" },
            ].map((row) => (
              <div key={row.name} className="rounded-lg bg-white border border-stone-200 px-2 py-1 space-y-1">
                <div className="flex justify-between text-[7px] font-medium">
                  <span className="truncate">{row.name}</span>
                  <span className="font-mono text-stone-500">{row.pct}</span>
                </div>
                <div className="h-1 rounded-full bg-stone-100 overflow-hidden">
                  <div className="h-full rounded-full bg-stone-900" style={{ width: row.pct }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      );

    default:
      return (
        <div className="w-full h-full bg-[#0a0c10] p-3 flex flex-col justify-between select-none relative overflow-hidden">
          <div className="absolute -right-6 -bottom-6 w-24 h-24 rounded-full bg-cyan-500/20 blur-xl" />
          <div className="text-[7px] font-mono text-cyan-300">CREATIVE DEVELOPER</div>
          <div className="space-y-0.5 relative">
            <div className="text-[12px] font-bold tracking-tight text-white leading-tight">
              BUILDING WORLDS
              <br />
              IN THE BROWSER.
            </div>
            <div className="text-[7px] text-zinc-400">AI 原生产品界面 · 浏览器实时渲染</div>
          </div>
          <div className="grid grid-cols-2 gap-1.5 relative">
            <div className="rounded bg-zinc-900/90 border border-zinc-800 p-1.5">
              <div className="text-[7px] text-cyan-300 font-mono">AI 工具</div>
              <div className="text-[8px] text-white font-semibold mt-0.5">Spatial OS</div>
            </div>
            <div className="rounded bg-zinc-900/90 border border-zinc-800 p-1.5">
              <div className="text-[7px] text-cyan-300 font-mono">交互视觉</div>
              <div className="text-[8px] text-white font-semibold mt-0.5">Kinetix Lab</div>
            </div>
          </div>
        </div>
      );
  }
}
