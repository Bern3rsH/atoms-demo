import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(process.cwd(), "public/vendor");
const outFile = path.join(outDir, "sandbox-libs.js");

fs.mkdirSync(outDir, { recursive: true });

await build({
  stdin: {
    contents: `
      import * as React from "react";
      import * as ReactDOM from "react-dom";
      import * as ReactDOMClient from "react-dom/client";
      import * as LucideReact from "lucide-react";

      window.React = React;
      window.__SANDBOX_LIBS__ = {
        react: React,
        "react-dom": ReactDOM,
        "react-dom/client": ReactDOMClient,
        "lucide-react": LucideReact,
      };
    `,
    resolveDir: process.cwd(),
    loader: "js",
  },
  bundle: true,
  minify: true,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  define: {
    "process.env.NODE_ENV": '"production"',
  },
  outfile: outFile,
});

const stats = fs.statSync(outFile);
console.log(`[sandbox-vendor] Built ${outFile} (${Math.round(stats.size / 1024)} KB)`);
