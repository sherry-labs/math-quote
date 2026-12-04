export type PlatformId = "gemini" | "chatgpt" | "deepseek";

export interface QuoteExtractionOptions {
  /** Delimiters wrapping inline LaTeX formulas (default: ["$", "$"]) */
  inlineDelimiters?: readonly [string, string];
  /** Delimiters wrapping display/block LaTeX formulas (default: ["$$\n", "\n$$"]) */
  blockDelimiters?: readonly [string, string];
  /** Whether to format the extracted text as a Markdown blockquote (> ...) */
  asBlockquote?: boolean;
}

export interface ExtractedQuote {
  /** Extracted clean Markdown + LaTeX text */
  text: string;
  /** True if at least one <ol><li> original item number was restored */
  hasRestoredListNumbers: boolean;
  /** Total number of inline + display formulas extracted */
  formulaCount: number;
}

export type MathSegment =
  | { readonly type: "text"; readonly content: string }
  | { readonly type: "inline-math"; readonly raw: string; readonly tex: string }
  | { readonly type: "display-math"; readonly raw: string; readonly tex: string };

export interface MathQuoteSettings {
  enableQuoteButton: boolean;
  enableCopyFix: boolean;
  enablePreviewBar: boolean;
  enableUserBubbleRender: boolean;
  quoteAsBlockquote: boolean;
}

export const DEFAULT_SETTINGS: Readonly<MathQuoteSettings> = {
  enableQuoteButton: true,
  enableCopyFix: true,
  enablePreviewBar: true,
  enableUserBubbleRender: true,
  quoteAsBlockquote: true,
};
