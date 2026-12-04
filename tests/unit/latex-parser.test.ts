import { describe, expect, it } from "vitest";
import { hasMathSegments, parseMathSegments } from "../../src/core";
import { FFT_BUTTERFLY, FFT_COMPLEXITY } from "../fixtures/math-fixtures";

describe("parseMathSegments", () => {
  it.each([
    "1 + 2 = 3",
    "x[n]",
    String.raw`\omega`,
    String.raw`[-\pi, \pi]`,
    FFT_COMPLEXITY,
    FFT_BUTTERFLY,
  ])("parses $%s$ as inline math", (tex) => {
    const raw = `$${tex}$`;
    expect(parseMathSegments(raw)).toEqual([{ type: "inline-math", raw, tex }]);
    expect(hasMathSegments(raw)).toBe(true);
  });

  it("preserves prose and recognizes parenthesized inline math", () => {
    const raw = String.raw`\(  x^2  \)`;
    expect(parseMathSegments(`before ${raw} after`)).toEqual([
      { type: "text", content: "before " },
      { type: "inline-math", raw, tex: "x^2" },
      { type: "text", content: " after" },
    ]);
  });

  it("keeps an incomplete opener as text before another complete formula", () => {
    const prefix = String.raw`Typing \(x, then `;
    const raw = String.raw`\(y\)`;
    expect(parseMathSegments(prefix + raw)).toEqual([
      { type: "text", content: prefix },
      { type: "inline-math", raw, tex: "y" },
    ]);
  });

  it.each([
    ["$$", "$$"],
    ["\\[", "\\]"],
  ])("parses %s...%s display math", (open, close) => {
    for (const inner of [" x^2 ", "\nx^2\n+ y^2\n"]) {
      const raw = `${open}${inner}${close}`;
      expect(parseMathSegments(raw)).toEqual([{ type: "display-math", raw, tex: inner.trim() }]);
    }
  });

  it.each([
    ["$$", "$$"],
    ["\\[", "\\]"],
  ])("strips matching blockquote prefixes for %s...%s", (open, close) => {
    const raw = `${open}\n > x[n] = 2\n > y[n] > 1\n >${close}`;
    expect(parseMathSegments(` > ${raw}`)).toEqual([
      { type: "text", content: " > " },
      { type: "display-math", raw, tex: "x[n] = 2\ny[n] > 1" },
    ]);
    const nested = `${open}\r\n> > x > 0\r\n> > ${close}`;
    expect(parseMathSegments(`> > ${nested}`)).toEqual([
      { type: "text", content: "> > " },
      { type: "display-math", raw: nested, tex: "x > 0" },
    ]);
  });

  it("distinguishes escaped dollars from delimiters and keeps original raw text", () => {
    const prose = String.raw`A literal \$price and `;
    const tex = String.raw`x + \$y`;
    const raw = `$${tex}$`;
    expect(parseMathSegments(prose + raw)).toEqual([
      { type: "text", content: prose },
      { type: "inline-math", raw, tex },
    ]);
    expect(parseMathSegments(String.raw`\\$x$`)).toEqual([
      { type: "text", content: String.raw`\\` },
      { type: "inline-math", raw: "$x$", tex: "x" },
    ]);
  });

  it("keeps currency in prose alongside math", () => {
    const prose = "The cost is $5 and $10 today, then ";
    expect(parseMathSegments(`${prose}$1 + 2 = 3$`)).toEqual([
      { type: "text", content: prose },
      { type: "inline-math", raw: "$1 + 2 = 3$", tex: "1 + 2 = 3" },
    ]);
  });

  it("skips single and multi-backtick inline code spans", () => {
    const code = "Use `$x$` and ``literal ` and $y$`` before ";
    expect(parseMathSegments(`${code}$z$`)).toEqual([
      { type: "text", content: code },
      { type: "inline-math", raw: "$z$", tex: "z" },
    ]);
  });

  it.each([
    "```latex\n$x$\n```\n",
    "~~~\n$$x$$\n~~~~\n",
    "````\n```\n$x$\n````\n",
    "> ```\n> $x$\n> ```\n",
  ])("keeps fenced code as text", (code) => {
    expect(parseMathSegments(`${code}$y$`)).toEqual([
      { type: "text", content: code },
      { type: "inline-math", raw: "$y$", tex: "y" },
    ]);
  });

  it.each([
    "The cost is $5 and $10 today",
    "Price: $5",
    String.raw`Literal \$x\$`,
    "$ x$",
    "$x $",
    "$x\n+y$",
    "$x\\\ny$",
    "typing $x",
    "typing $$x",
    String.raw`typing \(x`,
    String.raw`typing \[x`,
    String.raw`\(  \)`,
    "$$  $$",
    "```\n$x$",
  ])("preserves incomplete or plain text %j", (content) => {
    expect(parseMathSegments(content)).toEqual([{ type: "text", content }]);
    expect(hasMathSegments(content)).toBe(false);
  });
});
