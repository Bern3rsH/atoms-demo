import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Atoms Demo — 用 AI 团队构建可交互网页应用",
  description: "智能体驱动的多文件代码生成、实时可视化预览、Visual Edit 点选微调与云端持久化工作台",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="dark" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="bg-atoms-bg text-atoms-text antialiased selection:bg-atoms-accent/30 selection:text-white"
      >
        {children}
      </body>
    </html>
  );
}
