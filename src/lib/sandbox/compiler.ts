import { transform } from "sucrase";
import { normalizeProjectPath, type ProjectFileMap } from "@/lib/agent/schemas";

export const ALLOWED_SANDBOX_PACKAGES = new Set([
  "react",
  "react-dom",
  "react-dom/client",
  "lucide-react",
]);

export interface CompileErrorItem {
  file: string;
  message: string;
}

export interface CompileResult {
  ok: boolean;
  entryFile: string | null;
  compiledModules: Record<string, string>;
  cssContents: string[];
  errors: CompileErrorItem[];
}

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  swatches: [string, string, string, string];
  cssVariables: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "atoms-dark",
    name: "Atoms Obsidian",
    description: "深邃极简暗色，高对比度蓝白强调",
    swatches: ["#0f1117", "#181b23", "#4f7cff", "#f4f4f5"],
    cssVariables: `
      :root {
        --atoms-bg: #0f1117;
        --atoms-surface: #181b23;
        --atoms-primary: #4f7cff;
        --atoms-text: #f4f4f5;
      }
    `,
  },
  {
    id: "editorial-ivory",
    name: "Editorial Ivory",
    description: "暖白纸感杂志风，柔和陶土与墨黑层次",
    swatches: ["#faf8f4", "#ffffff", "#c25934", "#1c1917"],
    cssVariables: `
      :root {
        --atoms-bg: #faf8f4;
        --atoms-surface: #ffffff;
        --atoms-primary: #c25934;
        --atoms-text: #1c1917;
      }
      body { background-color: #faf8f4 !important; color: #1c1917 !important; }
    `,
  },
  {
    id: "emerald-studio",
    name: "Emerald Studio",
    description: "现代 SaaS 翡翠绿，清爽科技感",
    swatches: ["#071311", "#0e221e", "#10b981", "#ecfdf5"],
    cssVariables: `
      :root {
        --atoms-bg: #071311;
        --atoms-surface: #0e221e;
        --atoms-primary: #10b981;
        --atoms-text: #ecfdf5;
      }
      body { background-color: #071311 !important; color: #ecfdf5 !important; }
    `,
  },
  {
    id: "aurora-violet",
    name: "Aurora Violet",
    description: "夜幕紫罗兰渐变，适合 AI 产品与创意工具",
    swatches: ["#0c0a1a", "#171332", "#8b5cf6", "#f5f3ff"],
    cssVariables: `
      :root {
        --atoms-bg: #0c0a1a;
        --atoms-surface: #171332;
        --atoms-primary: #8b5cf6;
        --atoms-text: #f5f3ff;
      }
      body { background-color: #0c0a1a !important; color: #f5f3ff !important; }
    `,
  },
];

export function getThemePreset(themeId?: string | null): ThemePreset {
  return THEME_PRESETS.find((t) => t.id === themeId) ?? THEME_PRESETS[0];
}

const CODE_EXTENSIONS = [".tsx", ".ts", ".jsx", ".js"];

function isCodeFile(filePath: string): boolean {
  return CODE_EXTENSIONS.some((ext) => filePath.endsWith(ext));
}

function normalizePosix(parts: string[]): string {
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join("/");
}

export function resolveModulePath(
  fromFile: string,
  specifier: string,
  availableFiles: Set<string>
): string | null {
  if (specifier.endsWith(".css")) {
    return "__CSS_NOOP__";
  }

  if (specifier.startsWith("@/")) {
    const rest = specifier.slice(2);
    const directCandidates = [rest, `src/${rest}`];
    for (const base of directCandidates) {
      for (const ext of ["", ...CODE_EXTENSIONS, "/index.tsx", "/index.ts", "/index.jsx", "/index.js"]) {
        const candidate = normalizePosix((base + ext).split("/"));
        if (availableFiles.has(candidate)) return candidate;
      }
    }
    return null;
  }

  if (!specifier.startsWith("./") && !specifier.startsWith("../")) {
    return null;
  }

  const fromDir = fromFile.includes("/") ? fromFile.slice(0, fromFile.lastIndexOf("/")) : "";
  const baseCandidate = normalizePosix([...fromDir.split("/"), ...specifier.split("/")]);

  for (const ext of ["", ...CODE_EXTENSIONS, "/index.tsx", "/index.ts", "/index.jsx", "/index.js"]) {
    const candidate = `${baseCandidate}${ext}`;
    if (availableFiles.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function findEntryFile(files: ProjectFileMap): string | null {
  const normalizedKeys = Object.keys(files).map(normalizeProjectPath);
  const preferredOrder = [
    "App.tsx",
    "src/App.tsx",
    "App.jsx",
    "src/App.jsx",
    "index.tsx",
    "src/index.tsx",
    "main.tsx",
    "src/main.tsx",
  ];
  for (const candidate of preferredOrder) {
    if (normalizedKeys.includes(candidate)) {
      return candidate;
    }
  }
  return null;
}

const REQUIRE_REGEX = /\brequire\(\s*["']([^"']+)["']\s*\)/g;

export function compileProjectFiles(rawFiles: ProjectFileMap): CompileResult {
  const normalizedFiles: ProjectFileMap = {};
  for (const [k, v] of Object.entries(rawFiles)) {
    normalizedFiles[normalizeProjectPath(k)] = v;
  }

  const availableFiles = new Set(Object.keys(normalizedFiles));
  const entryFile = findEntryFile(normalizedFiles);
  const errors: CompileErrorItem[] = [];
  const compiledModules: Record<string, string> = {};
  const cssContents: string[] = [];

  if (!entryFile) {
    return {
      ok: false,
      entryFile: null,
      compiledModules: {},
      cssContents: [],
      errors: [{ file: "App.tsx", message: "缺少入口组件文件（如 App.tsx 或 src/App.tsx）" }],
    };
  }

  for (const [filePath, source] of Object.entries(normalizedFiles)) {
    if (filePath.endsWith(".css")) {
      cssContents.push(source);
      continue;
    }
    if (!isCodeFile(filePath)) {
      continue;
    }

    try {
      const transformed = transform(source, {
        transforms: ["typescript", "jsx", "imports"],
        jsxRuntime: "classic",
        production: true,
        filePath,
      });

      const code = transformed.code;

      // Validate all require() imports statically so broken packages are caught early
      let match: RegExpExecArray | null;
      REQUIRE_REGEX.lastIndex = 0;
      while ((match = REQUIRE_REGEX.exec(code)) !== null) {
        const specifier = match[1];
        if (specifier.endsWith(".css")) {
          continue;
        }
        if (ALLOWED_SANDBOX_PACKAGES.has(specifier)) {
          continue;
        }
        if (specifier.startsWith("./") || specifier.startsWith("../") || specifier.startsWith("@/")) {
          const resolved = resolveModulePath(filePath, specifier, availableFiles);
          if (!resolved) {
            errors.push({
              file: filePath,
              message: `无法解析相对模块 "${specifier}"，请确认对应文件已创建`,
            });
          }
          continue;
        }
        errors.push({
          file: filePath,
          message: `不支持外部依赖 "${specifier}"，仅支持内置包: ${Array.from(ALLOWED_SANDBOX_PACKAGES).join(", ")}`,
        });
      }

      compiledModules[filePath] = code;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push({ file: filePath, message: `语法/编译错误: ${message}` });
    }
  }

  return {
    ok: errors.length === 0,
    entryFile,
    compiledModules,
    cssContents,
    errors,
  };
}

function escapeInlineScript(str: string): string {
  return str.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
}

export interface PreviewHtmlOptions {
  origin: string;
  themeId?: string | null;
  channelId?: string;
  enableVisualBridge?: boolean;
}

export function buildPreviewHtml(
  rawFiles: ProjectFileMap,
  options: PreviewHtmlOptions
): { html: string; compileResult: CompileResult } {
  const compileResult = compileProjectFiles(rawFiles);
  const theme = getThemePreset(options.themeId);
  const channelId = options.channelId ?? "atoms-preview";
  const enableVisualBridge = options.enableVisualBridge ?? true;
  const vendorUrl = `${options.origin.replace(/\/$/, "")}/vendor/sandbox-libs.js`;

  if (!compileResult.ok || !compileResult.entryFile) {
    const errList = compileResult.errors
      .map((e) => `${e.file}: ${e.message}`)
      .join("\n");
    const safeErrorPayload = escapeInlineScript(JSON.stringify({ errors: compileResult.errors, channelId }));
    const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, sans-serif; background: #0f0f11; color: #f4f4f5; padding: 24px; }
    .card { max-width: 720px; margin: 40px auto; background: #18181b; border: 1px solid #ef444466; border-radius: 12px; padding: 20px; }
    h2 { margin: 0 0 10px; font-size: 16px; color: #f87171; }
    pre { margin: 0; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, Menlo, monospace; font-size: 13px; color: #fca5a5; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="card">
    <h2>构建预检未通过（可点击左下角 Resolve 一键修复）</h2>
    <pre>${errList.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</pre>
  </div>
  <script>
    (function() {
      var payload = ${safeErrorPayload};
      window.parent && window.parent.postMessage({
        type: "atoms:runtime-error",
        channelId: payload.channelId,
        message: payload.errors.map(function(e){ return e.file + ": " + e.message; }).join("\\n")
      }, "*");
    })();
  </script>
</body>
</html>`;
    return { html, compileResult };
  }

  const bundlePayload = escapeInlineScript(
    JSON.stringify({
      entryFile: compileResult.entryFile,
      modules: compileResult.compiledModules,
      channelId,
      enableVisualBridge,
    })
  );

  const combinedCss = [theme.cssVariables, ...compileResult.cssContents]
    .join("\n")
    .replace(/<\/style/gi, "<\\/style");

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <script>
    (function() {
      function createMemoryStorage() {
        var store = Object.create(null);
        return {
          get length() { return Object.keys(store).length; },
          key: function(i) { var keys = Object.keys(store); return i >= 0 && i < keys.length ? keys[i] : null; },
          getItem: function(k) { var key = String(k); return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null; },
          setItem: function(k, v) { store[String(k)] = String(v); },
          removeItem: function(k) { delete store[String(k)]; },
          clear: function() { store = Object.create(null); }
        };
      }
      var fallbacks = { localStorage: createMemoryStorage(), sessionStorage: createMemoryStorage() };
      ["localStorage", "sessionStorage"].forEach(function(prop) {
        try {
          var s = window[prop];
          s.setItem("__atoms_probe__", "1");
          s.removeItem("__atoms_probe__");
          fallbacks[prop] = s;
        } catch (_) {
          try {
            Object.defineProperty(window, prop, {
              configurable: true,
              enumerable: true,
              value: fallbacks[prop]
            });
          } catch (__) {}
        }
      });
      window.__ATOMS_SAFE_STORAGE__ = fallbacks;
    })();
  </script>
  <script src="https://cdn.tailwindcss.com"></script>
  <script src="${vendorUrl}"></script>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body, #root { min-height: 100%; margin: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, Inter, "PingFang SC", sans-serif; }
    ${combinedCss}
  </style>
</head>
<body>
  <div id="root"></div>
  <script>
    (function() {
      var PAYLOAD = ${bundlePayload};
      var CHANNEL = PAYLOAD.channelId;

      function emit(type, data) {
        try {
          window.parent && window.parent.postMessage(Object.assign({ type: type, channelId: CHANNEL }, data || {}), "*");
        } catch (e) {}
      }

      // Forward console logs and runtime errors to workspace Console & Issue Report
      ["log", "warn", "error"].forEach(function(level) {
        var orig = console[level];
        console[level] = function() {
          try {
            var text = Array.prototype.slice.call(arguments).map(function(a) {
              if (typeof a === "string") return a;
              try { return JSON.stringify(a); } catch(_) { return String(a); }
            }).join(" ");
            emit("atoms:console", { level: level, message: text.slice(0, 1500), timestamp: Date.now() });
          } catch (_) {}
          return orig && orig.apply(console, arguments);
        };
      });

      window.addEventListener("error", function(ev) {
        var msg = (ev && ev.message) ? ev.message : "未知运行时错误";
        emit("atoms:runtime-error", { message: msg });
      });

      window.addEventListener("unhandledrejection", function(ev) {
        var reason = ev && ev.reason ? (ev.reason.message || String(ev.reason)) : "Unhandled Promise Rejection";
        emit("atoms:runtime-error", { message: reason });
      });

      // Module loader for multi-file React + TS + Lucide sandbox
      var libs = window.__SANDBOX_LIBS__ || {};
      var React = libs.react;
      var ReactDOMClient = libs["react-dom/client"];

      if (!React || !ReactDOMClient) {
        emit("atoms:runtime-error", { message: "沙箱运行时库加载失败（sandbox-libs.js）" });
        document.getElementById("root").innerHTML = '<div style="padding:24px;color:#f87171;font-family:sans-serif">沙箱运行库加载失败，请刷新重试。</div>';
        return;
      }

      var moduleKeys = Object.keys(PAYLOAD.modules);
      var moduleSet = {};
      moduleKeys.forEach(function(k) { moduleSet[k] = true; });
      var cache = {};

      function normalizePosix(parts) {
        var stack = [];
        for (var i = 0; i < parts.length; i++) {
          var p = parts[i];
          if (!p || p === ".") continue;
          if (p === "..") stack.pop();
          else stack.push(p);
        }
        return stack.join("/");
      }

      function resolveLocal(fromFile, spec) {
        if (spec.slice(-4) === ".css") return "__CSS_NOOP__";
        var exts = ["", ".tsx", ".ts", ".jsx", ".js", "/index.tsx", "/index.ts", "/index.jsx", "/index.js"];
        if (spec.indexOf("@/") === 0) {
          var rest = spec.slice(2);
          var bases = [rest, "src/" + rest];
          for (var b = 0; b < bases.length; b++) {
            for (var e = 0; e < exts.length; e++) {
              var cand = normalizePosix((bases[b] + exts[e]).split("/"));
              if (moduleSet[cand]) return cand;
            }
          }
          return null;
        }
        var dir = fromFile.indexOf("/") >= 0 ? fromFile.slice(0, fromFile.lastIndexOf("/")) : "";
        var base = normalizePosix(dir.split("/").concat(spec.split("/")));
        for (var j = 0; j < exts.length; j++) {
          var c = base + exts[j];
          if (moduleSet[c]) return c;
        }
        return null;
      }

      function loadModule(filePath) {
        if (cache[filePath]) return cache[filePath].exports;
        var code = PAYLOAD.modules[filePath];
        if (typeof code !== "string") {
          throw new Error("模块不存在: " + filePath);
        }
        var mod = { exports: {} };
        cache[filePath] = mod;

        function localRequire(spec) {
          if (libs[spec]) return libs[spec];
          if (spec.slice(-4) === ".css") return {};
          var resolved = resolveLocal(filePath, spec);
          if (!resolved) {
            throw new Error("无法解析模块 '" + spec + "' (来自 " + filePath + ")");
          }
          if (resolved === "__CSS_NOOP__") return {};
          return loadModule(resolved);
        }

        var safeStorage = window.__ATOMS_SAFE_STORAGE__ || {};
        var fn = new Function("require", "module", "exports", "React", "localStorage", "sessionStorage", code);
        fn(localRequire, mod, mod.exports, React, safeStorage.localStorage, safeStorage.sessionStorage);
        return mod.exports;
      }

      // ErrorBoundary inside sandbox
      function SandboxErrorBoundary(props) {
        React.Component.call(this, props);
        this.state = { error: null };
      }
      SandboxErrorBoundary.prototype = Object.create(React.Component.prototype);
      SandboxErrorBoundary.prototype.constructor = SandboxErrorBoundary;
      SandboxErrorBoundary.getDerivedStateFromError = function(error) {
        return { error: error };
      };
      SandboxErrorBoundary.prototype.componentDidCatch = function(error) {
        emit("atoms:runtime-error", { message: error && error.message ? error.message : String(error) });
      };
      SandboxErrorBoundary.prototype.render = function() {
        if (this.state.error) {
          return React.createElement(
            "div",
            { style: { padding: "24px", background: "#18181b", color: "#fca5a5", minHeight: "100vh", fontFamily: "ui-monospace, monospace" } },
            React.createElement("h2", { style: { color: "#f87171", marginBottom: "8px", fontSize: "15px" } }, "运行时渲染异常（可点击左下角 Resolve 自动修复）"),
            React.createElement("pre", { style: { whiteSpace: "pre-wrap", fontSize: "13px" } }, String(this.state.error.message || this.state.error))
          );
        }
        return this.props.children;
      };

      try {
        var entryExports = loadModule(PAYLOAD.entryFile);
        var RootComponent = entryExports.default || entryExports.App || Object.values(entryExports).find(function(v) { return typeof v === "function"; });
        if (!RootComponent) {
          throw new Error("入口文件 " + PAYLOAD.entryFile + " 未导出 React 组件（请使用 export default）");
        }
        var rootEl = document.getElementById("root");
        var root = ReactDOMClient.createRoot(rootEl);
        root.render(React.createElement(SandboxErrorBoundary, null, React.createElement(RootComponent)));
        emit("atoms:ready", { entryFile: PAYLOAD.entryFile });
      } catch (err) {
        var errMsg = err && err.message ? err.message : String(err);
        emit("atoms:runtime-error", { message: errMsg });
        document.getElementById("root").innerHTML = '<div style="padding:24px;color:#fca5a5;background:#18181b;min-height:100vh;font-family:monospace"><strong>渲染失败:</strong><pre style="white-space:pre-wrap;margin-top:8px">' + errMsg.replace(/</g, "&lt;") + '</pre></div>';
      }

      // Visual Edit Inspector Bridge (Select Element + Live Temp Preview)
      if (PAYLOAD.enableVisualBridge) {
        var visualMode = false;
        var selectedEl = null;
        var hoverBox = document.createElement("div");
        var selectBox = document.createElement("div");
        var tagBadge = document.createElement("div");
        var originalSnapshots = new Map();

        hoverBox.style.cssText = "position:fixed;pointer-events:none;z-index:2147483640;border:2px solid #4f7cff;background:rgba(79,124,255,0.12);border-radius:4px;display:none;transition:all 60ms ease;";
        selectBox.style.cssText = "position:fixed;pointer-events:none;z-index:2147483641;border:2px solid #38bdf8;background:rgba(56,189,248,0.08);border-radius:4px;display:none;";
        tagBadge.style.cssText = "position:fixed;pointer-events:none;z-index:2147483642;background:#4f7cff;color:#fff;font-size:11px;font-family:ui-monospace,monospace;padding:2px 6px;border-radius:4px;display:none;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.35);";
        document.body.appendChild(hoverBox);
        document.body.appendChild(selectBox);
        document.body.appendChild(tagBadge);

        function isOverlayEl(el) {
          return !el || el === hoverBox || el === selectBox || el === tagBadge || el === document.body || el === document.documentElement;
        }

        function computeSelector(el) {
          if (el.id) return "#" + el.id;
          var path = [];
          var curr = el;
          var depth = 0;
          while (curr && curr.nodeType === 1 && curr !== document.body && depth < 6) {
            var tag = curr.tagName.toLowerCase();
            var parent = curr.parentElement;
            if (parent) {
              var siblings = Array.prototype.filter.call(parent.children, function(c) { return c.tagName === curr.tagName; });
              if (siblings.length > 1) {
                var idx = siblings.indexOf(curr) + 1;
                tag += ":nth-of-type(" + idx + ")";
              }
            }
            path.unshift(tag);
            curr = parent;
            depth++;
          }
          return path.join(" > ");
        }

        function positionBox(box, rect, showBadge, el) {
          box.style.display = "block";
          box.style.left = rect.left + "px";
          box.style.top = rect.top + "px";
          box.style.width = rect.width + "px";
          box.style.height = rect.height + "px";
          if (showBadge && el) {
            var cls = typeof el.className === "string" ? el.className.trim().split(/\\s+/).slice(0, 2).join(".") : "";
            tagBadge.textContent = el.tagName.toLowerCase() + (cls ? "." + cls : "");
            tagBadge.style.display = "block";
            tagBadge.style.left = Math.max(4, rect.left) + "px";
            tagBadge.style.top = Math.max(4, rect.top - 24) + "px";
          }
        }

        document.addEventListener("mousemove", function(ev) {
          if (!visualMode) return;
          var el = ev.target;
          if (isOverlayEl(el)) {
            hoverBox.style.display = "none";
            tagBadge.style.display = "none";
            return;
          }
          positionBox(hoverBox, el.getBoundingClientRect(), true, el);
        }, true);

        document.addEventListener("click", function(ev) {
          if (!visualMode) return;
          var el = ev.target;
          if (isOverlayEl(el)) return;
          ev.preventDefault();
          ev.stopPropagation();
          selectedEl = el;
          var rect = el.getBoundingClientRect();
          positionBox(selectBox, rect, false, el);
          var cs = window.getComputedStyle(el);
          var selector = computeSelector(el);
          var directText = el.childElementCount === 0 ? (el.textContent || "").trim() : (el.innerText || "").trim().slice(0, 240);
          emit("atoms:element-selected", {
            selector: selector,
            tagName: el.tagName.toLowerCase(),
            className: typeof el.className === "string" ? el.className : "",
            currentText: directText,
            computedStyles: {
              color: cs.color,
              backgroundColor: cs.backgroundColor,
              fontSize: cs.fontSize,
              textAlign: cs.textAlign,
              borderRadius: cs.borderRadius
            }
          });
        }, true);

        window.addEventListener("message", function(ev) {
          var data = ev.data;
          if (!data || data.channelId !== CHANNEL) return;
          if (data.type === "atoms:visual-edit-mode") {
            visualMode = !!data.enabled;
            document.body.style.cursor = visualMode ? "crosshair" : "";
            if (!visualMode) {
              hoverBox.style.display = "none";
              selectBox.style.display = "none";
              tagBadge.style.display = "none";
              selectedEl = null;
            }
          } else if (data.type === "atoms:apply-temp-preview") {
            try {
              var target = (data.selector && document.querySelector(data.selector)) || selectedEl;
              if (!target) return;
              if (!originalSnapshots.has(target)) {
                originalSnapshots.set(target, {
                  textContent: target.textContent,
                  style: target.getAttribute("style") || ""
                });
              }
              if (typeof data.newText === "string" && target.childElementCount === 0) {
                target.textContent = data.newText;
              }
              if (data.styles) {
                if (data.styles.color) target.style.color = data.styles.color;
                if (data.styles.backgroundColor) target.style.backgroundColor = data.styles.backgroundColor;
                if (data.styles.fontSize) target.style.fontSize = data.styles.fontSize;
                if (data.styles.textAlign) target.style.textAlign = data.styles.textAlign;
                if (data.styles.borderRadius) target.style.borderRadius = data.styles.borderRadius;
              }
              positionBox(selectBox, target.getBoundingClientRect(), false, target);
            } catch (_) {}
          } else if (data.type === "atoms:clear-temp-previews") {
            originalSnapshots.forEach(function(snap, el) {
              if (el.childElementCount === 0) el.textContent = snap.textContent;
              el.setAttribute("style", snap.style);
            });
            originalSnapshots.clear();
            selectBox.style.display = "none";
          }
        });
      }
    })();
  </script>
</body>
</html>`;

  return { html, compileResult };
}
