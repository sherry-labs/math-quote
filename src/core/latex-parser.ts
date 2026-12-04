import type { MathSegment } from "./types";

const FENCE = /^(?:(?:[ \t]*>)+[ \t]?)?[ \t]{0,3}(`{3,}|~{3,})([^\r\n]*)/;

function runEnd(input: string, start: number): number {
  let end = start + 1;
  while (end < input.length && input[end] === input[start]) end++;
  return end;
}

function fenceAt(input: string, start: number): RegExpMatchArray | null {
  if (start > 0 && input[start - 1] !== "\n") return null;
  return input.slice(start).match(FENCE);
}

function nextLine(input: string, start: number): number {
  const newline = input.indexOf("\n", start);
  return newline === -1 ? input.length : newline + 1;
}

function fencedCodeEnd(input: string, start: number): number | null {
  const opening = fenceAt(input, start);
  const marker = opening?.[1];
  if (!marker || (marker.startsWith("`") && opening?.[2]?.includes("`"))) return null;

  for (let line = nextLine(input, start); line < input.length; line = nextLine(input, line)) {
    const closing = fenceAt(input, line);
    if (closing?.[1]?.startsWith(marker) && !closing[2]?.trim()) return nextLine(input, line);
  }
  return input.length;
}

function inlineCodeEnd(input: string, start: number, openingEnd: number): number | null {
  for (let i = openingEnd; i < input.length; i++) {
    if (input[i - 1] === "\n" && (fenceAt(input, i) || /^[ \t]*\r?\n/.test(input.slice(i)))) break;
    if (input[i] !== "`") continue;
    const end = runEnd(input, i);
    if (end - i === openingEnd - start) return end;
    i = end - 1;
  }
  return null;
}

function findClosing(input: string, start: number, open: string, close: string): number | null {
  const singleDollar = close === "$";
  for (let i = start; i < input.length; i++) {
    const char = input[i];
    if (singleDollar && (char === "\r" || char === "\n")) return null;
    if (fenceAt(input, i)) return null;

    if (char === "`") {
      const end = runEnd(input, i);
      if (inlineCodeEnd(input, i, end) !== null) return null;
      i = end - 1;
      continue;
    }

    if (char === "$") {
      const end = runEnd(input, i);
      if (singleDollar) {
        // A second opener or a dollar adjacent to a price ends this attempt.
        return end - i === 1 && !/\s/.test(input[i - 1] ?? "") && !/\d/.test(input[end] ?? "")
          ? i
          : null;
      }
      if (close === "$$" && end - i === 2) return i;
      i = end - 1;
    } else if (char === "\\") {
      if (input.startsWith(close, i)) return i;
      if (input.startsWith(open, i)) return null;
      if (input[i + 1] !== "\r" && input[i + 1] !== "\n") i++;
    }
  }
  return null;
}

function unquoteDisplayTex(input: string, opening: number, tex: string): string {
  const lineStart = input.lastIndexOf("\n", opening - 1) + 1;
  const prefix = input.slice(lineStart, opening);
  if (!/^(?:[ \t]*>)+[ \t]*$/.test(prefix)) return tex;

  const depth = prefix.split(">").length - 1;
  const linePrefix = new RegExp(`(\\r\\n?|\\n)(?:[ \\t]*>){${depth}}[ \\t]?`, "g");
  return tex.replace(linePrefix, "$1");
}

export function parseMathSegments(input: string): MathSegment[] {
  const segments: MathSegment[] = [];
  let textStart = 0;

  for (let i = 0; i < input.length; ) {
    const fenceEnd = fencedCodeEnd(input, i);
    if (fenceEnd !== null) {
      i = fenceEnd;
      continue;
    }

    const char = input[i];
    if (char === "`") {
      const end = runEnd(input, i);
      i = inlineCodeEnd(input, i, end) ?? end;
      continue;
    }

    let close: string;
    let width: number;
    if (char === "$") {
      width = runEnd(input, i) - i;
      if (width > 2 || (width === 1 && /\s/.test(input[i + 1] ?? ""))) {
        i += width;
        continue;
      }
      close = width === 1 ? "$" : "$$";
    } else if (input.startsWith("\\(", i) || input.startsWith("\\[", i)) {
      width = 2;
      close = input[i + 1] === "(" ? "\\)" : "\\]";
    } else {
      i += char === "\\" ? 2 : 1;
      continue;
    }

    const closing = findClosing(input, i + width, input.slice(i, i + width), close);
    if (closing === null) {
      i += width;
      continue;
    }

    const display = close === "$$" || close === "\\]";
    const inner = input.slice(i + width, closing);
    const tex = (display ? unquoteDisplayTex(input, i, inner) : inner).trim();
    const end = closing + close.length;
    if (tex) {
      if (i > textStart) segments.push({ type: "text", content: input.slice(textStart, i) });
      segments.push({
        type: display ? "display-math" : "inline-math",
        raw: input.slice(i, end),
        tex,
      });
      textStart = end;
    }
    i = end;
  }

  if (textStart < input.length) segments.push({ type: "text", content: input.slice(textStart) });
  return segments;
}

export function hasMathSegments(input: string): boolean {
  return parseMathSegments(input).some((segment) => segment.type !== "text");
}
