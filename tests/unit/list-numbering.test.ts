import { describe, expect, it } from "vitest";
import { getListNestingDepth, getOrderedListItemNumber } from "../../src/core";

function makeList(tag: "ol" | "ul", values: (string | null)[]) {
  const list = document.createElement(tag);
  const items = values.map((value) => {
    const item = document.createElement("li");
    if (value !== null) item.setAttribute("value", value);
    list.append(item);
    return item;
  });
  return { list, items };
}

describe("getOrderedListItemNumber", () => {
  it("counts direct list items only and defaults to one", () => {
    const { list, items } = makeList("ol", [null, null, null]);
    list.prepend(document.createElement("template"));
    items[0]?.append(makeList("ol", [null, null]).list);
    expect(items.map(getOrderedListItemNumber)).toEqual([1, 2, 3]);
  });

  it("respects signed starts, value resets, and invalid or non-finite attributes", () => {
    const { list, items } = makeList("ol", [null, "  +5 ", "no value", "9".repeat(400), "0", null]);
    list.setAttribute("start", "-2");
    expect(items.map(getOrderedListItemNumber)).toEqual([-2, 5, 6, 7, 0, 1]);
  });

  it("counts down in reversed lists and uses the direct item count as the default start", () => {
    const { list, items } = makeList("ol", [null, "-4", null]);
    list.setAttribute("reversed", "");
    list.prepend(document.createElement("template"));
    expect(items.map(getOrderedListItemNumber)).toEqual([3, -4, -5]);
    list.setAttribute("start", "10");
    expect(items.map(getOrderedListItemNumber)).toEqual([10, -4, -5]);
    list.setAttribute("start", "invalid");
    expect(items.map(getOrderedListItemNumber)).toEqual([3, -4, -5]);
  });

  it("returns null for unordered and detached items", () => {
    expect(makeList("ul", ["5"]).items.map(getOrderedListItemNumber)).toEqual([null]);
    expect(getOrderedListItemNumber(document.createElement("li"))).toBeNull();
  });
});

describe("getListNestingDepth", () => {
  it("counts ancestor items across mixed lists up to the optional boundary", () => {
    const top = document.createElement("li");
    const { list } = makeList("ul", [null]);
    const middle = list.firstElementChild as HTMLLIElement;
    const innerList = document.createElement("ol");
    const inner = document.createElement("li");
    top.append(list);
    middle.append(innerList);
    innerList.append(inner);
    expect(getListNestingDepth(top)).toBe(0);
    expect(getListNestingDepth(middle)).toBe(1);
    expect(getListNestingDepth(inner)).toBe(2);
    expect(getListNestingDepth(inner, list)).toBe(1);
    expect(getListNestingDepth(inner, middle)).toBe(0);
  });
});
