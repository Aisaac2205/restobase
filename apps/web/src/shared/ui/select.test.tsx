import { describe, it, expect, beforeAll, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

function renderSelect(valueClassName?: string) {
  render(
    <Select value="orders" onValueChange={() => {}}>
      <SelectTrigger aria-label="Connection">
        <SelectValue className={valueClassName} placeholder="Pick one" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="orders">orders-production-primary-with-a-very-long-name</SelectItem>
      </SelectContent>
    </Select>,
  );
  return document.querySelector('[data-slot="select-value"]') as HTMLElement;
}

// Radix Select.Value discards the className it is given, so a long value never
// truncated. jsdom ignores CSS: this pins the class contract the browser renders.
describe("SelectValue", () => {
  it("truncates a long value: the shrinkable flex item of the trigger carries truncate", () => {
    const value = renderSelect();

    expect(value.parentElement).toHaveAttribute("data-slot", "select-trigger");
    expect(value).toHaveClass("min-w-0", "truncate");
    expect(value).toHaveTextContent("orders-production-primary-with-a-very-long-name");
  });

  it("keeps the classes a caller adds", () => {
    const value = renderSelect("text-xs");

    expect(value).toHaveClass("truncate", "text-xs");
  });
});

// jsdom ignores CSS: this pins the touch-target contract the browser renders.
describe("Select touch targets", () => {
  // jsdom lacks scrollIntoView, which Radix calls on the selected item when open.
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("is 44px tall on phones and compact from sm up, and its items keep a 44px minimum on phones", async () => {
    render(
      <Select value="a" open onValueChange={() => {}}>
        <SelectTrigger aria-label="Pick">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">A</SelectItem>
        </SelectContent>
      </Select>,
    );

    // Open, Radix hides everything outside the list from assistive tech.
    expect(screen.getByRole("combobox", { hidden: true })).toHaveClass(
      "data-[size=default]:h-11",
      "sm:data-[size=default]:h-9",
    );
    expect(await screen.findByRole("option", { name: "A" })).toHaveClass("min-h-11", "sm:min-h-0");
  });
});
