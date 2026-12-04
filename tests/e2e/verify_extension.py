"""Offline Chromium E2E acceptance test for the built math-quote MV3 extension.

Loads the real unpacked `dist/` extension into local portable Chromium via Playwright,
routes `https://gemini.google.com/app` to a realistic offline Gemini mock page with
strict Trusted Types CSP (`require-trusted-types-for 'script'`), and verifies all
Milestone 2 acceptance criteria end-to-end.
"""

from __future__ import annotations

import json
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DIST_DIR = ROOT / "dist"
KATEX_JS = ROOT / "node_modules/katex/dist/katex.min.js"
KATEX_CSS = ROOT / "node_modules/katex/dist/katex.min.css"

MOCK_HTML = r"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>Google Gemini (Offline E2E Mock)</title>
  <link rel="stylesheet" href="https://gemini.google.com/__mock__/katex.min.css" />
  <style>
    body {
      margin: 0;
      font: 15px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif;
      background: #ffffff;
      color: #1f1f1f;
      padding-bottom: 180px;
    }
    main {
      max-width: 820px;
      margin: 24px auto;
      padding: 0 24px;
    }
    model-response, user-query {
      display: block;
      margin: 18px 0;
    }
    model-response {
      background: #f8fafd;
      border: 1px solid #e3e8f0;
      border-radius: 16px;
      padding: 16px 20px;
    }
    user-query {
      background: #e9eef6;
      border-radius: 18px;
      padding: 12px 16px;
      margin-left: auto;
      max-width: 78%;
    }
    .query-text-line {
      margin: 0;
      white-space: pre-wrap;
    }
    .math-block {
      margin: 10px 0;
    }
    input-container {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      display: flex;
      justify-content: center;
      padding: 14px 24px 20px;
      background: linear-gradient(transparent, #ffffff 30%);
    }
    .input-area-container {
      width: 100%;
      max-width: 820px;
    }
    div.input-area[data-node-type="input-area"] {
      border: 1px solid #c4c7c5;
      border-radius: 24px;
      background: #ffffff;
      padding: 10px 16px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06);
    }
    fieldset.input-area-fieldset {
      border: 0;
      margin: 0;
      padding: 0;
      display: flex;
      align-items: flex-end;
      gap: 10px;
    }
    rich-textarea {
      display: block;
      flex: 1;
    }
    div.ql-editor {
      min-height: 28px;
      max-height: 160px;
      overflow: auto;
      outline: none;
    }
    div.ql-editor p {
      margin: 0;
    }
    .composer-actions {
      display: flex;
      gap: 8px;
      align-items: center;
    }
    button.send-btn {
      padding: 6px 14px;
      border-radius: 16px;
      border: 0;
      background: #0b57d0;
      color: #fff;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <main id="chat-history">
    <user-query id="voyager-bubble">
      <div class="query-text" data-voyager-rendered="true">
        <p class="query-text-line">已由 Voyager 渲染：<span class="katex-mock-voyager"></span></p>
      </div>
    </user-query>

    <model-response id="dtft-response">
      <div class="markdown">
        <ol id="dtft-list">
          <li id="dtft-item-1"></li>
          <li id="dtft-item-2"></li>
        </ol>
      </div>
    </model-response>

    <model-response id="fft-response">
      <div class="markdown">
        <ol id="fft-list">
          <li id="fft-item-1"></li>
          <li id="fft-item-2"></li>
          <li id="fft-item-3"></li>
        </ol>
      </div>
    </model-response>
  </main>

  <input-container class="hide-on-print input-gradient-overlay">
    <div class="input-area-container">
      <input-area-v2>
        <div class="input-area" data-node-type="input-area">
          <fieldset class="input-area-fieldset" role="none">
            <input id="file-upload" type="file" aria-label="上传图片" />
            <rich-textarea>
              <div
                id="composer-editor"
                class="ql-editor ql-blank textarea"
                contenteditable="true"
                role="textbox"
                aria-multiline="true"
                aria-label="为 Gemini 输入提示"
              ><p><br /></p></div>
            </rich-textarea>
            <div class="composer-actions">
              <button id="send-btn" class="send-btn" type="button">发送</button>
            </div>
          </fieldset>
        </div>
      </input-area-v2>
    </div>
  </input-container>

  <script src="https://gemini.google.com/__mock__/katex.min.js"></script>
  <script src="https://gemini.google.com/__mock__/mock-init.js"></script>
</body>
</html>
"""

MOCK_INIT_JS = r"""
(() => {
  function makeMath(tex, display, includeDataMath = true) {
    const el = document.createElement(display ? "div" : "span");
    el.className = display ? "math-block" : "math-inline";
    if (includeDataMath) el.setAttribute("data-math", tex);
    window.katex.render(tex, el, { displayMode: display, throwOnError: false });
    return el;
  }

  // Pre-rendered Voyager-like user bubble
  const voyagerTarget = document.querySelector(".katex-mock-voyager");
  if (voyagerTarget) {
    window.katex.render("E = mc^2", voyagerTarget, { displayMode: false, throwOnError: false });
  }

  // DTFT list
  const dtft1 = document.getElementById("dtft-item-1");
  dtft1.append(
    document.createTextNode("DTFT 正变换：时域序列 "),
    makeMath("x[n]", false),
    document.createTextNode(" 的频域变量为 "),
    makeMath("\\omega", false),
    document.createTextNode("，公式如下："),
    makeMath("X(e^{j\\omega}) = \\sum_{n=-\\infty}^{\\infty} x[n] e^{-j\\omega n}", true),
    document.createTextNode("这是正变换说明。")
  );

  const dtft2 = document.getElementById("dtft-item-2");
  dtft2.append(
    document.createTextNode("DTFT 反变换：给定频谱 "),
    makeMath("X(e^{j\\omega})", false),
    document.createTextNode("，在区间 "),
    makeMath("[-\\pi, \\pi]", false, false),
    document.createTextNode(" 上积分："),
    makeMath("x[n] = \\frac{1}{2\\pi} \\int_{-\\pi}^{\\pi} X(e^{j\\omega}) e^{j\\omega n} \\, d\\omega", true, false),
    document.createTextNode("即可恢复原序列。多余尾部文字。")
  );

  // FFT list
  const fft1 = document.getElementById("fft-item-1");
  fft1.append(document.createTextNode("Radix-2 DIT-FFT 偶奇分解"));
  const fft2 = document.getElementById("fft-item-2");
  fft2.append(
    document.createTextNode("蝶形旋转因子 "),
    makeMath("W_N^k = e^{-j\\frac{2\\pi}{N}k}", false)
  );
  const fft3 = document.getElementById("fft-item-3");
  fft3.append(
    document.createTextNode("计算复杂度 "),
    makeMath("O(N \\log_2 N)", false)
  );

  // Composer submit & upload tracking
  window.__SUBMITTED_PROMPTS__ = [];
  window.__UPLOADED_FILES__ = [];
  const editor = document.getElementById("composer-editor");
  const sendBtn = document.getElementById("send-btn");
  const fileInput = document.getElementById("file-upload");
  const chatHistory = document.getElementById("chat-history");

  function readEditorText() {
    const ps = Array.from(editor.children).filter((c) => c.localName === "p");
    if (ps.length) return ps.map((p) => p.textContent || "").join("\n");
    return editor.innerText || "";
  }

  editor.addEventListener("input", () => {
    editor.classList.toggle("ql-blank", !readEditorText().trim());
  });

  fileInput.addEventListener("change", () => {
    window.__UPLOADED_FILES__ = Array.from(fileInput.files || []).map((f) => f.name);
  });

  sendBtn.addEventListener("click", () => {
    const raw = readEditorText().trim();
    if (!raw) return;
    window.__SUBMITTED_PROMPTS__.push(raw);

    const userQuery = document.createElement("user-query");
    userQuery.className = "sent-user-query";
    const queryText = document.createElement("div");
    queryText.className = "query-text";
    for (const line of raw.split("\n")) {
      const p = document.createElement("p");
      p.className = "query-text-line";
      p.textContent = line;
      queryText.appendChild(p);
    }
    userQuery.appendChild(queryText);
    chatHistory.appendChild(userQuery);

    const emptyP = document.createElement("p");
    emptyP.appendChild(document.createElement("br"));
    editor.replaceChildren(emptyP);
    editor.classList.add("ql-blank");
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  });
})();
"""


def assert_eq(actual, expected, label: str) -> None:
    if actual != expected:
        raise AssertionError(f"{label} mismatch:\n  expected: {expected!r}\n  actual:   {actual!r}")


def run_e2e() -> None:
    if not (DIST_DIR / "manifest.json").exists():
        raise FileNotFoundError(f"Built extension not found in {DIST_DIR}")

    katex_js_bytes = KATEX_JS.read_bytes()
    katex_css_bytes = KATEX_CSS.read_bytes()

    console_errors: list[str] = []
    page_errors: list[str] = []
    failed_requests: list[str] = []

    with tempfile.TemporaryDirectory(prefix="mq-e2e-profile-") as profile_dir:
        with sync_playwright() as p:
            context = p.chromium.launch_persistent_context(
                user_data_dir=profile_dir,
                headless=True,
                channel="chromium",
                viewport={"width": 1280, "height": 900},
                ignore_default_args=["--disable-extensions"],
                args=["--enable-unsafe-extension-debugging"],
            )
            browser_cdp = context.browser.new_browser_cdp_session()
            loaded = browser_cdp.send("Extensions.loadUnpacked", {"path": str(DIST_DIR.resolve())})
            ext_id_from_cdp = loaded.get("id")
            assert ext_id_from_cdp, f"Extensions.loadUnpacked did not return id: {loaded}"
            page: Page = context.pages[0] if context.pages else context.new_page()

            page.on(
                "console",
                lambda msg: console_errors.append(f"[{msg.type}] {msg.text}")
                if msg.type == "error"
                else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on(
                "requestfailed",
                lambda req: failed_requests.append(f"{req.url}: {req.failure}"),
            )

            # Intercept https://gemini.google.com/app with strict Trusted Types CSP!
            katex_fonts_dir = ROOT / "node_modules/katex/dist/fonts"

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

            page.goto("https://gemini.google.com/app", wait_until="networkidle")
            page.wait_for_function(
                "() => document.getElementById('math-quote-katex-fonts') !== null && "
                "document.querySelector('[data-math-quote-ui=\"quote-button\"]') !== null",
                timeout=8000,
            )

            # 1. Verify light-DOM KaTeX font injection & Trusted Types zero errors
            font_style_text = page.evaluate(
                "() => document.getElementById('math-quote-katex-fonts')?.textContent ?? ''"
            )
            assert "chrome-extension://" in font_style_text, "Missing chrome-extension:// font URLs"
            assert "KaTeX_Main-Regular.woff2" in font_style_text, "Missing KaTeX_Main-Regular.woff2"

            # Extract extension ID from injected font URL for popup test
            ext_id = page.evaluate(
                """() => {
                  const css = document.getElementById('math-quote-katex-fonts')?.textContent ?? '';
                  const m = css.match(/chrome-extension:\\/\\/([a-z]+)\\//);
                  return m ? m[1] : null;
                }"""
            )
            assert ext_id, "Could not resolve extension ID"

            # 2. Verify REAL MOUSE DRAG selection on DTFT item 2 (starting mid-sentence, stopping before trailing text)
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
            page.wait_for_timeout(150)

            quote_btn_state = page.evaluate(
                """() => {
                  const host = document.querySelector('[data-math-quote-ui="quote-button"]');
                  return {
                    exists: Boolean(host),
                    hidden: host ? host.hidden : true,
                    label: host?.shadowRoot?.querySelector('button')?.textContent ?? '',
                    selectionText: window.getSelection()?.toString() ?? '',
                  };
                }"""
            )
            assert quote_btn_state["exists"], "Floating quote button host missing"
            assert not quote_btn_state["hidden"], (
                f"Floating quote button disappeared after real mouse drag! state={quote_btn_state}"
            )
            assert_eq(quote_btn_state["label"], "引用到输入框", "Quote button label")

            # Click floating quote button via real pointer click
            btn_box = page.evaluate(
                """() => {
                  const host = document.querySelector('[data-math-quote-ui="quote-button"]');
                  const r = host.shadowRoot.querySelector('button').getBoundingClientRect();
                  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
                }"""
            )
            page.mouse.click(btn_box["x"], btn_box["y"])
            page.wait_for_timeout(150)

            composer_after_quote = page.evaluate(
                """() => {
                  const ed = document.getElementById('composer-editor');
                  return ed.innerText;
                }"""
            )
            assert "> 2. 给定频谱 $X(e^{j\\omega})$" in composer_after_quote, (
                f"Missing preserved 2. or inline math in composer: {composer_after_quote!r}"
            )
            assert "[-\\pi, \\pi]" in composer_after_quote, "Missing annotation-extracted inline math"
            assert "\\frac{1}{2\\pi} \\int_{-\\pi}^{\\pi}" in composer_after_quote, (
                "Missing display integral formula"
            )
            assert "DTFT 正变换" not in composer_after_quote, "Leaked item 1 text!"
            assert "DTFT 反变换：" not in composer_after_quote, "Leaked unselected prefix of item 2!"
            assert "多余尾部文字" not in composer_after_quote, "Leaked unselected suffix of item 2!"

            # 3. Verify Docked Shadow DOM KaTeX Preview Strip (position, math rendering, collapse)
            preview_info = page.evaluate(
                """() => {
                  const host = document.querySelector('[data-math-quote-ui="preview-strip"]');
                  const anchor = document.querySelector('div.input-area[data-node-type="input-area"]');
                  const sr = host?.shadowRoot;
                  const hr = host?.getBoundingClientRect();
                  const ar = anchor?.getBoundingClientRect();
                  return {
                    hidden: host ? host.hidden : true,
                    badge: sr?.querySelector('.count')?.textContent ?? '',
                    katexCount: sr?.querySelectorAll('.katex').length ?? 0,
                    hasDisplay: Boolean(sr?.querySelector('.katex-display')),
                    hasFraction: Boolean(sr?.querySelector('.mfrac')),
                    hasIntegral: Boolean(sr?.querySelector('.mop')),
                    gapAboveAnchor: hr && ar ? Math.round(ar.top - hr.bottom) : null,
                    widthDiff: hr && ar ? Math.round(Math.abs(hr.width - ar.width)) : null,
                  };
                }"""
            )
            assert not preview_info["hidden"], "Preview strip should be visible for quoted formulas"
            assert preview_info["katexCount"] >= 3, f"Expected >=3 rendered KaTeX nodes: {preview_info}"
            assert preview_info["hasDisplay"], "Expected display math in preview strip"
            assert preview_info["hasFraction"], "Expected rendered fraction (.mfrac) in preview strip"
            assert preview_info["hasIntegral"], "Expected rendered integral (.mop) in preview strip"
            assert preview_info["gapAboveAnchor"] is not None and 0 <= preview_info["gapAboveAnchor"] <= 16, (
                f"Preview strip not docked flush above send bar: {preview_info}"
            )
            assert preview_info["widthDiff"] is not None and preview_info["widthDiff"] <= 2, (
                f"Preview strip width does not match composer anchor: {preview_info}"
            )

            # Collapse / Expand toggle
            page.evaluate(
                "() => document.querySelector('[data-math-quote-ui=\"preview-strip\"]').shadowRoot.querySelector('button').click()"
            )
            assert page.evaluate(
                "() => document.querySelector('[data-math-quote-ui=\"preview-strip\"]').shadowRoot.querySelector('.body').hidden"
            ), "Preview body should hide when collapsed"
            page.evaluate(
                "() => document.querySelector('[data-math-quote-ui=\"preview-strip\"]').shadowRoot.querySelector('button').click()"
            )
            assert not page.evaluate(
                "() => document.querySelector('[data-math-quote-ui=\"preview-strip\"]').shadowRoot.querySelector('.body').hidden"
            ), "Preview body should show when expanded"

            # 4. Native Undo (Ctrl+Z), IME composition safety, image upload untouched
            page.keyboard.press("Control+z")
            page.wait_for_timeout(120)
            after_undo = page.evaluate(
                "() => document.getElementById('composer-editor').innerText.trim()"
            )
            assert after_undo == "", f"Native Ctrl+Z should revert quoted insertion, got: {after_undo!r}"
            # Auto-hide when composer is empty / plain text
            assert page.evaluate(
                "() => document.querySelector('[data-math-quote-ui=\"preview-strip\"]').hidden"
            ), "Preview strip should auto-hide after Ctrl+Z clears math"

            # Plain text typing -> stays hidden
            page.click("#composer-editor")
            page.keyboard.type("普通中文追问没有公式")
            page.wait_for_timeout(120)
            assert page.evaluate(
                "() => document.querySelector('[data-math-quote-ui=\"preview-strip\"]').hidden"
            ), "Preview strip should stay hidden on plain text"

            # Simulate IME compositionstart -> insert math -> compositionend
            page.evaluate(
                """() => {
                  const ed = document.getElementById('composer-editor');
                  ed.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: 'qiuhe' }));
                }"""
            )
            page.keyboard.type("，再看求和 $\\sum_{k=0}^{N-1} x[k]$")
            page.wait_for_timeout(80)
            hidden_during_ime = page.evaluate(
                "() => document.querySelector('[data-math-quote-ui=\"preview-strip\"]').hidden"
            )
            assert hidden_during_ime, "Preview strip must pause updates during active IME composition"
            page.evaluate(
                """() => {
                  const ed = document.getElementById('composer-editor');
                  ed.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '求和' }));
                }"""
            )
            page.wait_for_timeout(120)
            assert not page.evaluate(
                "() => document.querySelector('[data-math-quote-ui=\"preview-strip\"]').hidden"
            ), "Preview strip should render immediately after compositionend"

            # File upload input completely functional
            page.set_input_files(
                "#file-upload",
                {"name": "spectrum.png", "mimeType": "image/png", "buffer": b"\x89PNG\r\n\x1a\n"},
            )
            assert_eq(
                page.evaluate("() => window.__UPLOADED_FILES__"),
                ["spectrum.png"],
                "Image upload input",
            )

            # 5. Cross-item DTFT selection + Ctrl+C clipboard fix
            copied_text = page.evaluate(
                """() => {
                  const li1 = document.getElementById('dtft-item-1');
                  const li2 = document.getElementById('dtft-item-2');
                  const startNode = li1.childNodes[2];
                  const endNode = li2.childNodes[2];
                  const range = document.createRange();
                  range.setStart(startNode, startNode.data.indexOf('频域'));
                  range.setEnd(endNode, '，在'.length);
                  const sel = window.getSelection();
                  sel.removeAllRanges();
                  sel.addRange(range);
                  const dt = new DataTransfer();
                  const ev = new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: dt });
                  li1.dispatchEvent(ev);
                  return { prevented: ev.defaultPrevented, text: dt.getData('text/plain') };
                }"""
            )
            assert copied_text["prevented"], "Ctrl+C copy event should be intercepted for DTFT cross-item selection"
            assert copied_text["text"].startswith("1. 频域变量为 $\\omega$"), (
                f"Unexpected cross-item start: {copied_text['text']!r}"
            )
            assert "\n2. DTFT 反变换：给定频谱 $X(e^{j\\omega})$，在" in copied_text["text"], (
                f"Missing preserved 2. in cross-item copy: {copied_text['text']!r}"
            )
            assert "多余尾部文字" not in copied_text["text"], "Leaked text outside cross-item range"

            # 6. Submit prompt -> verify raw LaTeX zero tampering + user bubble render + toggle + Voyager coexistence
            expected_prompt = (
                "请对比：$\\sum_{n=-\\infty}^{\\infty} x[n] e^{-j\\omega n}$ 与 "
                "$$x[n] = \\frac{1}{2\\pi} \\int_{-\\pi}^{\\pi} X(e^{j\\omega}) e^{j\\omega n} \\, d\\omega$$"
            )
            page.evaluate(
                """(txt) => {
                  const ed = document.getElementById('composer-editor');
                  const p = document.createElement('p');
                  p.textContent = txt;
                  ed.replaceChildren(p);
                  ed.classList.remove('ql-blank');
                  ed.dispatchEvent(new Event('input', { bubbles: true }));
                }""",
                expected_prompt,
            )
            page.wait_for_timeout(100)
            page.click("#send-btn")
            page.wait_for_timeout(200)

            submitted = page.evaluate("() => window.__SUBMITTED_PROMPTS__")
            assert_eq(submitted, [expected_prompt], "Submitted raw LaTeX prompt (zero tampering)")

            bubble_check = page.evaluate(
                """() => {
                  const sent = document.querySelector('.sent-user-query .query-text');
                  const host = sent?.querySelector('[data-math-quote-ui="user-bubble"]');
                  const sr = host?.shadowRoot;
                  const origLine = sent?.querySelector('.query-text-line');
                  const voyagerHost = document.querySelector('#voyager-bubble [data-math-quote-ui="user-bubble"]');
                  return {
                    hasHost: Boolean(host),
                    katexCount: sr?.querySelectorAll('.katex').length ?? 0,
                    hasDisplay: Boolean(sr?.querySelector('.katex-display')),
                    toggleText: sr?.querySelector('button')?.textContent ?? '',
                    origDisplay: origLine ? getComputedStyle(origLine).display : null,
                    voyagerSkipped: voyagerHost === null,
                  };
                }"""
            )
            assert bubble_check["hasHost"], f"User bubble renderer did not mount: {bubble_check}"
            assert bubble_check["katexCount"] >= 2, f"Expected >=2 KaTeX nodes in user bubble: {bubble_check}"
            assert bubble_check["hasDisplay"], "Expected display math in user bubble"
            assert_eq(bubble_check["toggleText"], "源码", "Initial bubble toggle label")
            assert_eq(bubble_check["origDisplay"], "none", "Original raw line hidden in render mode")
            assert bubble_check["voyagerSkipped"], "Voyager pre-rendered bubble must be skipped!"

            # Toggle to source mode -> original raw LaTeX restored verbatim
            page.evaluate(
                "() => document.querySelector('.sent-user-query [data-math-quote-ui=\"user-bubble\"]').shadowRoot.querySelector('button').click()"
            )
            source_mode = page.evaluate(
                """() => {
                  const sent = document.querySelector('.sent-user-query .query-text');
                  const host = sent.querySelector('[data-math-quote-ui="user-bubble"]');
                  const origLine = sent.querySelector('.query-text-line');
                  return {
                    toggleText: host.shadowRoot.querySelector('button').textContent,
                    renderedHidden: host.shadowRoot.querySelector('.mq-bubble-rendered').hidden,
                    origDisplay: getComputedStyle(origLine).display,
                    origText: origLine.textContent,
                  };
                }"""
            )
            assert_eq(source_mode["toggleText"], "渲染", "Source mode toggle label")
            assert source_mode["renderedHidden"], "Rendered view should hide in source mode"
            assert source_mode["origDisplay"] != "none", "Original raw text should be visible in source mode"
            assert_eq(source_mode["origText"], expected_prompt, "Original raw text preserved verbatim")

            # Toggle back to rendered mode
            page.evaluate(
                "() => document.querySelector('.sent-user-query [data-math-quote-ui=\"user-bubble\"]').shadowRoot.querySelector('button').click()"
            )

            # 7. Popup live settings sync test
            # Put math back in composer so preview strip is visible
            page.evaluate(
                """() => {
                  const ed = document.getElementById('composer-editor');
                  const p = document.createElement('p');
                  p.textContent = '$x[n] = \\\\frac{1}{2}$';
                  ed.replaceChildren(p);
                  ed.classList.remove('ql-blank');
                  ed.dispatchEvent(new Event('input', { bubbles: true }));
                }"""
            )
            page.wait_for_timeout(120)
            assert not page.evaluate(
                "() => document.querySelector('[data-math-quote-ui=\"preview-strip\"]').hidden"
            ), "Preview should be visible before popup toggle"

            popup_page = context.new_page()
            popup_page.goto(f"chrome-extension://{ext_id}/popup/index.html", wait_until="domcontentloaded")
            popup_page.wait_for_function(
                "() => !document.querySelector('input[name=\"enablePreviewBar\"]').disabled",
                timeout=5000,
            )
            popup_page.click('input[name="enablePreviewBar"]')
            popup_page.click('input[name="enableUserBubbleRender"]')
            page.wait_for_timeout(200)

            assert page.evaluate(
                "() => document.querySelector('[data-math-quote-ui=\"preview-strip\"]').hidden"
            ), "Preview strip should hide immediately when disabled in popup"
            assert page.evaluate(
                "() => document.querySelector('.sent-user-query [data-math-quote-ui=\"user-bubble\"]') === null"
            ), "User bubble renderer should cleanly unmount when disabled in popup"

            # Re-enable both switches
            popup_page.click('input[name="enablePreviewBar"]')
            popup_page.click('input[name="enableUserBubbleRender"]')
            page.wait_for_timeout(200)
            assert not page.evaluate(
                "() => document.querySelector('[data-math-quote-ui=\"preview-strip\"]').hidden"
            ), "Preview strip should reappear when re-enabled in popup"
            assert page.evaluate(
                "() => document.querySelector('.sent-user-query [data-math-quote-ui=\"user-bubble\"]') !== null"
            ), "User bubble renderer should remount when re-enabled in popup"

            # Final CSP / Trusted Types / Console Error check
            assert not console_errors, f"Console errors encountered: {json.dumps(console_errors, ensure_ascii=False)}"
            assert not page_errors, f"Page errors encountered: {json.dumps(page_errors, ensure_ascii=False)}"
            assert not failed_requests, f"Failed requests encountered: {json.dumps(failed_requests, ensure_ascii=False)}"

            print("PLAYWRIGHT E2E PASS: All 7 acceptance suites verified with 0 console/page/CSP errors!")
            context.close()


if __name__ == "__main__":
    try:
        run_e2e()
    except Exception as exc:
        print(f"PLAYWRIGHT E2E FAILED: {exc}", file=sys.stderr)
        sys.exit(1)
