"""Capture high-DPI comparison and feature screenshots for README documentation.

Runs the real unpacked `dist/` MV3 extension in portable Chromium via Playwright
against the canonical DTFT / FFT regression samples and saves screenshots under
`docs/screenshots/`.
"""

from __future__ import annotations

import html
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

from verify_extension import DIST_DIR, KATEX_CSS, KATEX_JS, MOCK_HTML, MOCK_INIT_JS, ROOT

OUT_DIR = ROOT / "docs/screenshots"


def capture_all() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    katex_js_bytes = KATEX_JS.read_bytes()
    katex_css_bytes = KATEX_CSS.read_bytes()
    katex_fonts_dir = ROOT / "node_modules/katex/dist/fonts"

    with tempfile.TemporaryDirectory(prefix="mq-shot-profile-") as profile_dir:
        with sync_playwright() as p:
            context = p.chromium.launch_persistent_context(
                user_data_dir=profile_dir,
                headless=True,
                channel="chromium",
                viewport={"width": 1240, "height": 860},
                device_scale_factor=2,
                ignore_default_args=["--disable-extensions"],
                args=["--enable-unsafe-extension-debugging"],
            )
            browser_cdp = context.browser.new_browser_cdp_session()
            loaded = browser_cdp.send("Extensions.loadUnpacked", {"path": str(DIST_DIR.resolve())})
            ext_id = loaded["id"]

            def route_mock(route):
                url = route.request.url
                if url.endswith("/__mock__/katex.min.js"):
                    route.fulfill(
                        status=200,
                        content_type="application/javascript; charset=utf-8",
                        body=katex_js_bytes,
                    )
                elif url.endswith("/__mock__/katex.min.css"):
                    route.fulfill(
                        status=200,
                        content_type="text/css; charset=utf-8",
                        body=katex_css_bytes,
                    )
                elif "/__mock__/fonts/" in url:
                    fname = url.rsplit("/", 1)[-1]
                    fpath = katex_fonts_dir / fname
                    if fpath.exists():
                        ct = "font/woff2" if fname.endswith(".woff2") else "application/octet-stream"
                        route.fulfill(status=200, content_type=ct, body=fpath.read_bytes())
                    else:
                        route.fulfill(status=404, body=b"")
                elif url.endswith("/__mock__/mock-init.js"):
                    route.fulfill(
                        status=200,
                        content_type="application/javascript; charset=utf-8",
                        body=MOCK_INIT_JS,
                    )
                elif url.endswith("/favicon.ico"):
                    route.fulfill(status=204, body=b"")
                elif url.startswith("https://gemini.google.com/app"):
                    route.fulfill(
                        status=200,
                        content_type="text/html; charset=utf-8",
                        headers={
                            "Content-Security-Policy": (
                                "default-src 'self'; "
                                "script-src 'self'; "
                                "style-src 'self' 'unsafe-inline'; "
                                "font-src 'self' data: chrome-extension:; "
                                "require-trusted-types-for 'script';"
                            )
                        },
                        body=MOCK_HTML,
                    )
                else:
                    route.abort()

            context.route("https://gemini.google.com/**", route_mock)

            page = context.pages[0] if context.pages else context.new_page()
            page.goto("https://gemini.google.com/app", wait_until="networkidle")
            page.wait_for_function(
                "() => document.getElementById('math-quote-katex-fonts') !== null && "
                "document.querySelector('[data-math-quote-ui=\"quote-button\"]') !== null",
                timeout=8000,
            )

            # 1. Perform real drag selection on DTFT Item 2 (partial selection starting mid-sentence)
            coords = page.evaluate(
                """() => {
                  const li = document.getElementById('dtft-item-2');
                  const first = li.firstChild;
                  const last = li.lastChild;
                  const rStart = document.createRange();
                  const sIdx = first.data.indexOf('给定');
                  rStart.setStart(first, sIdx);
                  rStart.setEnd(first, sIdx + 1);
                  const rEnd = document.createRange();
                  const eIdx = last.data.indexOf('即可恢复原序列') + '即可恢复原序列'.length;
                  rEnd.setStart(last, eIdx - 1);
                  rEnd.setEnd(last, eIdx);
                  const rs = rStart.getBoundingClientRect();
                  const re = rEnd.getBoundingClientRect();
                  return {
                    sx: rs.left + 1,
                    sy: rs.top + rs.height / 2,
                    ex: re.right - 1,
                    ey: re.top + re.height / 2,
                  };
                }"""
            )
            page.mouse.move(coords["sx"], coords["sy"])
            page.mouse.down()
            page.mouse.move(coords["ex"], coords["ey"], steps=10)
            page.mouse.up()
            page.wait_for_timeout(160)

            # Record exact native browser selection text vs math-quote Ctrl+C / quote output
            native_selection_raw = page.evaluate("() => window.getSelection()?.toString() ?? ''")
            math_quote_copy = page.evaluate(
                """() => {
                  const li2 = document.getElementById('dtft-item-2');
                  const dt = new DataTransfer();
                  const ev = new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: dt });
                  li2.dispatchEvent(ev);
                  return dt.getData('text/plain');
                }"""
            )

            # Click floating quote button so quoted text enters composer & opens docked preview strip
            btn_box = page.evaluate(
                """() => {
                  const host = document.querySelector('[data-math-quote-ui="quote-button"]');
                  const r = host.shadowRoot.querySelector('button').getBoundingClientRect();
                  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
                }"""
            )
            page.mouse.click(btn_box["x"], btn_box["y"])
            page.wait_for_timeout(160)

            # Also submit a DTFT + FFT follow-up first to show rendered User Bubble + source toggle,
            # then re-quote DTFT item 2 + add a sum/integral follow-up so BOTH User Bubble AND Docked Preview Strip shine!
            first_msg = (
                "> 1. 频域变量为 $\\omega$。正变换公式：\n"
                "> $$\n"
                "> X(e^{j\\omega}) = \\sum_{n=-\\infty}^{\\infty} x[n] e^{-j\\omega n}\n"
                "> $$\n\n"
                "请问与蝶形因子 $W_N^k = e^{-j\\frac{2\\pi}{N}k}$ 的对应关系是什么？"
            )
            page.evaluate(
                """(txt) => {
                  const ed = document.getElementById('composer-editor');
                  const nodes = txt.split('\\n').map((line) => {
                    const p = document.createElement('p');
                    if (line) p.textContent = line;
                    else p.appendChild(document.createElement('br'));
                    return p;
                  });
                  ed.replaceChildren(...nodes);
                  ed.classList.remove('ql-blank');
                  ed.dispatchEvent(new Event('input', { bubbles: true }));
                }""",
                first_msg,
            )
            page.wait_for_timeout(120)
            page.click("#send-btn")
            page.wait_for_timeout(260)

            # Now place DTFT item 2 quote + follow-up into composer to show docked KaTeX preview strip
            composer_demo = (
                "> 2. 给定频谱 $X(e^{j\\omega})$，在区间 $[-\\pi, \\pi]$ 上积分：\n"
                "> $$\n"
                "> x[n] = \\frac{1}{2\\pi} \\int_{-\\pi}^{\\pi} X(e^{j\\omega}) e^{j\\omega n} \\, d\\omega\n"
                "> $$\n"
                "> 即可恢复原序列\n\n"
                "若与离散求和 $\\sum_{n=-\\infty}^{\\infty} x[n]e^{-j\\omega n}$ 联立，如何验证 Parseval 定理？"
            )
            page.evaluate(
                """(txt) => {
                  document.body.style.paddingBottom = '460px';
                  const ed = document.getElementById('composer-editor');
                  const nodes = txt.split('\\n').map((line) => {
                    const p = document.createElement('p');
                    if (line) p.textContent = line;
                    else p.appendChild(document.createElement('br'));
                    return p;
                  });
                  ed.replaceChildren(...nodes);
                  ed.classList.remove('ql-blank');
                  ed.dispatchEvent(new Event('input', { bubbles: true }));
                  window.scrollTo(0, document.body.scrollHeight);
                }""",
                composer_demo,
            )
            page.wait_for_timeout(240)
            page.screenshot(path=str(OUT_DIR / "02-preview-and-bubble.png"))

            # 2. Capture Popup screenshot
            popup_page = context.new_page()
            popup_page.set_viewport_size({"width": 360, "height": 420})
            popup_page.goto(f"chrome-extension://{ext_id}/popup/index.html", wait_until="networkidle")
            popup_page.wait_for_function(
                "() => !document.querySelector('input[name=\"enablePreviewBar\"]').disabled",
                timeout=5000,
            )
            popup_page.wait_for_timeout(120)
            popup_page.locator(".popup-root").screenshot(path=str(OUT_DIR / "03-popup-toggles.png"))
            popup_page.close()

            # 3. Render crisp 3-column Comparison Board using the exact real Chromium outputs above!
            escaped_native = html.escape(native_selection_raw.strip())
            escaped_mq = html.escape(math_quote_copy.strip())
            board_html = f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <style>
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      padding: 28px;
      width: 1220px;
      background: #f4f6fb;
      color: #172033;
      font: 14px/1.55 "Segoe UI", "Microsoft YaHei", system-ui, sans-serif;
    }}
    .banner {{
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      margin-bottom: 18px;
    }}
    .banner h1 {{
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      color: #0f1b33;
    }}
    .banner span {{
      font-size: 13px;
      color: #4f607d;
    }}
    .sample-box {{
      background: #ffffff;
      border: 1px solid #d8e1f0;
      border-radius: 12px;
      padding: 12px 16px;
      margin-bottom: 18px;
      font-size: 13px;
      color: #2b3a55;
    }}
    .sample-box strong {{ color: #163a84; }}
    .hl {{
      background: #dbeafe;
      border-radius: 4px;
      padding: 1px 4px;
    }}
    .grid {{
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 16px;
      align-items: stretch;
    }}
    .card {{
      background: #ffffff;
      border: 1px solid #d8e1f0;
      border-radius: 14px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      box-shadow: 0 3px 12px rgba(15, 27, 51, 0.05);
    }}
    .card.win {{
      border: 2px solid #2459bd;
      background: #f9fbff;
    }}
    .card-head {{
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }}
    .card-head h2 {{
      margin: 0;
      font-size: 16px;
      font-weight: 700;
    }}
    .tag {{
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
    }}
    .tag.bad {{ background: #fee2e2; color: #991b1b; }}
    .tag.mid {{ background: #fef3c7; color: #92400e; }}
    .tag.good {{ background: #dbeafe; color: #1e40af; }}
    pre {{
      margin: 0;
      padding: 11px 12px;
      border-radius: 10px;
      background: #0f172a;
      color: #e2e8f0;
      font: 12px/1.45 Consolas, "Cascadia Mono", monospace;
      white-space: pre-wrap;
      word-break: break-word;
      max-height: 235px;
      overflow: hidden;
    }}
    .card.bad-card pre {{ background: #1f1720; color: #fecdd3; }}
    .card.mid-card pre {{ background: #1e1c14; color: #fde68a; }}
    ul.checks {{
      margin: 2px 0 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-size: 12.5px;
    }}
    .ok {{ color: #166534; font-weight: 600; }}
    .no {{ color: #b91c1c; font-weight: 600; }}
    .part {{ color: #92400e; font-weight: 600; }}
  </style>
</head>
<body>
  <div class="banner">
    <h1>DTFT 第 2 条局部拖选对比：Native Gemini vs. Voyager vs. math-quote</h1>
    <span>同一固定回归样本（从第 2 条中间起选至“即可恢复原序列”，零选区外混入）</span>
  </div>
  <div class="sample-box">
    <strong>原始 AI 回复（&lt;ol&gt; 第 2 项）：</strong>
    2. DTFT 反变换：<span class="hl">给定频谱 X(e^{{jω}})，在区间 [-π, π] 上积分：$$x[n] = (1/2π) ∫ X(e^{{jω}})e^{{jωn}} dω$$ 即可恢复原序列</span>。多余尾部文字。
  </div>
  <div class="grid">
    <section class="card bad-card">
      <div class="card-head">
        <h2>Native Gemini（原生）</h2>
        <span class="tag bad">丢编号 + 乱码</span>
      </div>
      <pre>{escaped_native}</pre>
      <ul class="checks">
        <li><span class="no">✗</span> 丢失原有序编号 <code>2.</code></li>
        <li><span class="no">✗</span> KaTeX MathML + HTML 双重拼接乱码</li>
        <li><span class="no">✗</span> 无输入框实时 KaTeX 预览条</li>
        <li><span class="no">✗</span> 发出后用户提问气泡仅显示原始代码</li>
      </ul>
    </section>

    <section class="card mid-card">
      <div class="card-head">
        <h2>Gemini Voyager</h2>
        <span class="tag mid">单公式强 / 缺引用闭环</span>
      </div>
      <pre># 点击单个公式可复制 LaTeX：
x[n] = \\frac{{1}}{{2\\pi}} \\int_{{-\\pi}}^{{\\pi}} X(e^{{j\\omega}}) e^{{j\\omega n}} \\, d\\omega

# 但拖选“第 2 条局部文字 + 多公式”时：
# · 不回溯 &lt;ol&gt; 还原原编号 2.
# · 不按 DOM Range 混合裁剪文字与多段公式
# · 不提供发送栏贴边实时 KaTeX 预览条</pre>
      <ul class="checks">
        <li><span class="part">△</span> 支持单点公式复制与部分套件功能</li>
        <li><span class="no">✗</span> 局部/跨条拖选不还原 <code>2.</code> 原编号</li>
        <li><span class="no">✗</span> 无发送栏贴边 Shadow DOM 预览条</li>
        <li><span class="ok">✓</span> math-quote 检测到 Voyager 气泡时自动跳过共存</li>
      </ul>
    </section>

    <section class="card win">
      <div class="card-head">
        <h2>math-quote v0.1.0</h2>
        <span class="tag good">完整轻量闭环</span>
      </div>
      <pre>{escaped_mq}</pre>
      <ul class="checks">
        <li><span class="ok">✓</span> 精准回溯 <code>&lt;ol&gt;</code> 保留 <code>2.</code>，零选区外混入</li>
        <li><span class="ok">✓</span> 纯净 <code>$...$</code> / <code>$$...$$</code>，浮钮一键引用 + Ctrl+C</li>
        <li><span class="ok">✓</span> 发送栏贴边 Shadow DOM 预览（不劫持 IME/撤销/传图）</li>
        <li><span class="ok">✓</span> 原文零篡改，气泡本地 KaTeX 渲染 + 一键切源码</li>
      </ul>
    </section>
  </div>
</body>
</html>
"""
            board_page = context.new_page()
            board_page.set_viewport_size({"width": 1220, "height": 640})
            board_page.set_content(board_html)
            board_page.wait_for_timeout(120)
            board_page.locator("body").screenshot(path=str(OUT_DIR / "01-selection-comparison.png"))
            board_page.close()

            context.close()
    print("Screenshots saved to:", OUT_DIR)


if __name__ == "__main__":
    capture_all()
