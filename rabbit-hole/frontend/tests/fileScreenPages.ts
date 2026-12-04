/**
 * Shared helpers for tests that read the paginated Investigation File.
 * Must be used while a FileScreen is rendered.
 */
import { fireEvent, screen } from "@testing-library/react";

const MAX_PAGES = 200;

function isDisabled(testId: string): boolean {
  return (screen.getByTestId(testId) as HTMLButtonElement).disabled;
}

/** Rewind to page 1. */
export function goToFirstPage(): void {
  let guard = 0;
  while (!isDisabled("file-prev") && guard++ < MAX_PAGES) fireEvent.click(screen.getByTestId("file-prev"));
}

/** Navigate to the first page of the given kind; throws if none exists. */
export function goToPageKind(kind: "turning_point" | "cards" | "sources" | "notes"): HTMLElement {
  goToFirstPage();
  let guard = 0;
  for (;;) {
    const page = screen.getByTestId("file-page");
    if (page.getAttribute("data-page-kind") === kind) return page;
    if (isDisabled("file-next") || guard++ > MAX_PAGES) throw new Error(`no ${kind} page`);
    fireEvent.click(screen.getByTestId("file-next"));
  }
}

/**
 * Visit every page in order and return a detached container holding a clone of
 * each page, so existing querySelectorAll / within() assertions see all content.
 */
export function collectAllPages(): HTMLElement {
  goToFirstPage();
  const holder = document.createElement("div");
  let guard = 0;
  for (;;) {
    holder.appendChild(screen.getByTestId("file-page").cloneNode(true));
    if (isDisabled("file-next") || guard++ > MAX_PAGES) break;
    fireEvent.click(screen.getByTestId("file-next"));
  }
  goToFirstPage();
  return holder;
}
