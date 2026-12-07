# math-quote

> 面向网页版理工科用户的轻量开源 Chrome / Edge Manifest V3 浏览器扩展  
> 打通 **Gemini 网页版 / PWA** 里「**精准引用带公式的有序列表 → 贴边实时预览 → 发送后气泡渲染**」完整闭环。

[简体中文](README.md) · [English](README.en.md) · [架构设计](DESIGN.md) · [开发路线](ROADMAP.md) · [变更日志](CHANGELOG.md)

---

## 为什么做 math-quote？

在 Gemini 网页版阅读数学、信号处理、算法或物理推导时，只要拖选一段带公式的有序列表追问，经常会遇到三个连环痛点：

1. **拖选复制丢编号 + 公式乱码**：从 `<ol>` 第 2 条中间起选或跨条拖选时，原编号 `2.` 会丢失或重置为 `1.`，KaTeX 隐藏的 MathML 与可视化 HTML 还会拼成双重乱码。
2. **发出去前盲写 LaTeX**：把公式放进输入框修改追问时完全看不到分式、求和、积分的排版效果；而强行接管官方输入框又会破坏中文输入法（IME）、`Ctrl+Z` 撤销和图片上传。
3. **发出去后用户气泡仍是源码**：提交后自己的问题气泡只显示原始 `$ ... $` / `$$ ... $$`，回顾长推导非常吃力。

`math-quote` 专注解决这三件事，不做臃肿的全家桶，**绝不改写或接管原生输入框**，核心算法抽成平台无关的 TypeScript 模块（`src/core/`），便于后续扩展 ChatGPT 与 DeepSeek。

---

## 核心功能

1. **精准选区提取（保原编号 + 纯净 LaTeX）**
   - 从 DOM `Range` 回溯外层 `<ol>` 与前序 `<li>` 计数（完整遵循 HTML 标准的 `start`、`value`、`reversed` 与嵌套层级），即使从第 2 条中间起选也能准确还原 `2.`，选区外文字零混入。
   - 自动识别 `[data-math]` 与 `annotation[encoding="application/x-tex"]`，输出纯净 `$...$` / `$$...$$`，杜绝 MathML 与 `.katex-html` 重复拼接。
   - 提供选区浮钮 **「引用到输入框」**（可选 Markdown 引用块 `>`）以及可选的 **`Ctrl+C` 自动修正**。
2. **发送栏贴边 KaTeX 实时预览条（Shadow DOM 隔离 + 本地 KaTeX）**
   - 仅当输入框包含公式时紧贴发送栏正上方出现，无公式自动隐藏，支持一键折叠/展开。
   - Shadow DOM 宿主直接挂在 `document.body` 下，绝不侵入 Angular 输入框树；中文输入法 `compositionstart` 期间自动暂停读取，完整保留 IME、`Ctrl+Z` 撤销、拖拽传图与快捷键。
3. **用户提问气泡本地 KaTeX 渲染（兼容 Voyager）**
   - 提交给 Gemini 的始终是**零篡改的纯文本 LaTeX 原文**。
   - 发出后使用同一套本地打包的 KaTeX 渲染用户气泡公式，支持一键 **「源码 / 渲染」** 无损切换；若检测到气泡已包含 `.katex`（如已安装 Gemini Voyager），自动跳过避免冲突。
   - 扩展弹窗提供 5 项独立开关，实时生效无需刷新页面。

---

## 实测对比：Native Gemini vs. Voyager vs. math-quote

使用同一组 **DTFT 正反变换（`1.` / `2.` + 行内与块级公式）** 固定回归样本，从第 2 条中间起选到「即可恢复原序列」：

![DTFT 第 2 条局部拖选对比：Native Gemini vs. Voyager vs. math-quote](docs/screenshots/01-selection-comparison.png)

| 能力维度 | Native Gemini | Gemini Voyager | math-quote v0.1.0 |
| --- | :---: | :---: | :---: |
| 从第 2 条中间起选还原原编号 `2.` | ✗ 丢失编号 | ✗ 不支持 | ✓ 精准还原，零选区外混入 |
| 跨条拖选保留 `1.` / `2.` + 多公式混合提取 | ✗ MathML 乱码 | △ 仅单点复制单个公式 | ✓ 浮钮一键引用 + `Ctrl+C` 自动修正 |
| 发送栏贴边 Shadow DOM KaTeX 实时预览 | ✗ 无 | ✗ 无 | ✓ 本地 KaTeX，无公式自动隐藏，支持折叠 |
| 发送原文零篡改 + 保留 IME / 撤销 / 传图 | ✓ 原生 | ✓ | ✓ 零接管原生输入框 |
| 用户提问气泡本地 KaTeX 渲染 + 一键切源码 | ✗ 仅源码 | △ 套件内置 | ✓ Shadow DOM 渲染，自动跳过 Voyager 气泡 |
| 零 `innerHTML`（Trusted Types / CSP 安全） | — | — | ✓ 全程 `katex.render` 纯 DOM 构建 |

### 发送栏贴边实时预览 & 用户气泡渲染效果

![发送栏贴边 KaTeX 实时预览与用户提问气泡渲染](docs/screenshots/02-preview-and-bubble.png)

### 扩展弹窗独立开关

![math-quote 弹窗 5 项独立开关](docs/screenshots/03-popup-toggles.png)

---

## 安装与使用（Chrome / Edge）

### 方式一：下载 Release 压缩包（推荐）
1. 前往 GitHub Releases 下载 `math-quote-v0.1.0.zip` 并解压到本地目录。
2. 在 Chrome 打开 `chrome://extensions`（Edge 打开 `edge://extensions`），开启右上角 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择解压后的目录。
4. 打开或刷新 `https://gemini.google.com/app` 即可使用。

### 方式二：从源码本地构建
要求 `Node.js >= 22` 与 `pnpm >= 10`：

```bash
pnpm install
pnpm build
```

构建完成后，在浏览器中加载 `dist/` 目录即可。

---

## 隐私与安全设计

- **100% 本地离线渲染**：KaTeX 脚本、样式与 20 个 `.woff2` 字体全部本地打包，不请求任何外部 CDN，不收集或上传任何用户数据。
- **最小权限原则**：仅申请 `storage` 权限（保存开关状态）与 `https://gemini.google.com/*` 主机匹配。
- **Trusted Types 零风险**：源码零 `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `eval`，在 Gemini 严格 CSP 下零报错运行。

---

## 开发与验证

```bash
pnpm typecheck   # TypeScript 严格类型检查
pnpm lint        # Biome 格式与静态检查
pnpm test        # 离线 Vitest + jsdom 单元测试（含 DTFT / FFT 固定回归样本）
pnpm build       # 构建 dist/（IIFE content.js + popup + 本地 KaTeX woff2）
```

离线 Chromium 端到端自动化验收（真实加载 `dist/` 解压扩展 + 严格 `require-trusted-types-for 'script'` CSP 模拟页）：

```bash
python tests/e2e/verify_extension.py
```

---

## 架构概览与多平台扩展

- `src/core/`：完全平台无关的纯 TypeScript 引擎（零 `chrome.*` 依赖），包含 `math-extractor.ts`、`list-numbering.ts`、`range-extractor.ts`、`latex-parser.ts`、`katex-renderer.ts`。
- `src/adapters/`：站点适配接口 `SiteAdapter` 与 `GeminiAdapter`，后续支持 ChatGPT / DeepSeek 只需新增对应 Adapter 与 `manifest.json` 域名匹配。
- `src/extension/` 与 `src/popup/`：MV3 浮钮、Shadow DOM 预览条、用户气泡渲染器与弹窗开关。

---

## License

[MIT](LICENSE)
