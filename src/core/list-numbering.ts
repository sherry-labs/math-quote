function parseIntegerAttribute(attribute: string | null): number | null {
  // HTML integer parsing reads the signed decimal prefix after ASCII whitespace.
  const prefix = attribute?.match(/^[\t\n\f\r ]*([+-]?\d+)/)?.[1];
  const value = Number(prefix);
  return Number.isInteger(value) ? value || 0 : null;
}

export function getOrderedListItemNumber(li: HTMLLIElement): number | null {
  const list = li.parentElement;
  if (list?.tagName !== "OL") return null;

  const items = Array.from(list.children).filter((child) => child.tagName === "LI");
  const reversed = list.hasAttribute("reversed");
  let number = parseIntegerAttribute(list.getAttribute("start")) ?? (reversed ? items.length : 1);
  for (const item of items) {
    number = parseIntegerAttribute(item.getAttribute("value")) ?? number;
    if (item === li) return number;
    number += reversed ? -1 : 1;
  }
  return null;
}

/** Count ancestor list items below the optional boundary. */
export function getListNestingDepth(li: HTMLLIElement, boundary?: Node | null): number {
  let depth = 0;
  for (let parent = li.parentNode; parent && parent !== boundary; parent = parent.parentNode) {
    if ((parent as Element).tagName === "LI") depth++;
  }
  return depth;
}
