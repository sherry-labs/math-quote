const DISPLAY_WRAPPER = ".math-block, [data-math-block], .katex-display";
const DISPLAY_SELECTOR = `${DISPLAY_WRAPPER}, math[display="block"]`;
const DECLARED_WRAPPER = `${DISPLAY_WRAPPER}, .math-inline, [data-math-inline], [data-math]`;
const MATH_WRAPPER = `${DECLARED_WRAPPER}, .katex`;
const TEX_ANNOTATION = 'annotation[encoding="application/x-tex"]';

export function isMathElement(el: Element): boolean {
  return (
    el.matches(DECLARED_WRAPPER) ||
    (el.matches(".katex") && !el.parentElement?.closest(DISPLAY_WRAPPER))
  );
}

/** Find the outermost math wrapper up to and including the boundary. */
export function findOutermostMathRoot(node: Node, boundary?: Node | null): HTMLElement | null {
  let root: HTMLElement | null = null;
  for (let current: Node | null = node; current; current = current.parentNode) {
    if (current.nodeType === current.ELEMENT_NODE && isMathElement(current as Element)) {
      root = current as HTMLElement;
    }
    if (current === boundary) break;
  }
  return root;
}

function readTexAttribute(el: Element): string | undefined {
  return el.getAttribute("data-math")?.trim() || el.getAttribute("data-tex")?.trim();
}

function findTexAttribute(el: Element): string | undefined {
  const direct = readTexAttribute(el);
  if (direct) return direct;

  for (let ancestor = el.parentElement; ancestor; ancestor = ancestor.parentElement) {
    if (!ancestor.matches(MATH_WRAPPER)) continue;
    const tex = readTexAttribute(ancestor);
    if (tex) return tex;
  }

  const descendants = Array.from(el.children);
  for (const descendant of descendants) {
    if (descendant.matches(MATH_WRAPPER)) {
      const tex = readTexAttribute(descendant);
      if (tex) return tex;
    }
    descendants.push(...descendant.children);
  }
}

export function extractLatexFromMathElement(el: Element): { tex: string; display: boolean } | null {
  const tex =
    findTexAttribute(el) ||
    el.querySelector(`:is(.katex, .katex-mathml) ${TEX_ANNOTATION}`)?.textContent?.trim();
  if (!tex) return null;

  const display = Boolean(el.closest(DISPLAY_SELECTOR) || el.querySelector(DISPLAY_SELECTOR));
  return { tex, display };
}
