import type { PlatformId } from "../core/types";

export interface SiteAdapter {
  readonly id: PlatformId;
  matches(url: URL): boolean;
  isInsideAssistantMessage(node: Node): boolean;
  getComposerEditor(): HTMLElement | null;
  getComposerAnchor(): HTMLElement | null;
  getComposerText(editor: HTMLElement): string;
  insertQuoteIntoComposer(editor: HTMLElement, text: string): boolean;
  findUserBubbles(root: ParentNode): HTMLElement[];
  extractUserBubbleRawText(bubble: HTMLElement): string;
}
