/**
 * Cork/paper theme for cards (task 6.1).
 * Validates: Requirements 1.2, 1.3, 1.4, 1.10, 1.11, 1.12, 4.1, 4.3, 4.4, 4.5, 10.2, 10.3
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import type { ComponentType } from "react";
import { StoryCard } from "../src/components/board/cards/StoryCard";
import { PersonCard } from "../src/components/board/cards/PersonCard";
import { OrgCard } from "../src/components/board/cards/OrgCard";
import { EventCard } from "../src/components/board/cards/EventCard";
import { QuoteCard } from "../src/components/board/cards/QuoteCard";
import { DocumentCard } from "../src/components/board/cards/DocumentCard";
import { QuestionCard } from "../src/components/board/cards/QuestionCard";
import { GhostCard } from "../src/components/board/cards/GhostCard";
import {
  COLORS, INK, BOARD_THEME, STICKY_NOTE_PAPER, WRITTEN_NOTE_PAPER, FONT_STACKS,
  paperStyleCss, decorativeTransition,
} from "../src/components/board/cards/cardStyles";
import { TYPOGRAPHY } from "../src/lib/designTokens";
import { contrastRatio } from "../src/lib/flickerPlan";
import { paperStyleForType } from "../src/lib/paperStyle";
import type { Card, CardType } from "../src/types";

function makeCard(type: CardType, overrides: Partial<Card> = {}): Card {
  return {
    id: `card-${type}`, type, title: `Sample ${type}`, body: "Body text.",
    date: null, source_id: "src-1", is_turning_point: false, is_ghost: false, ...overrides,
  };
}
function renderCard(Component: unknown, card: Card) {
  const C = Component as ComponentType<{ data: { card: Card } }>;
  return render(<C data={{ card }} />);
}
const cases: [CardType, unknown][] = [
  ["story", StoryCard], ["person", PersonCard], ["organization", OrgCard],
  ["event", EventCard], ["quote", QuoteCard], ["document", DocumentCard],
  ["question", QuestionCard],
];

describe("card theme", () => {
  it.each(cases)("%s card has a push pin, source indicator and its paper style", (type, C) => {
    const { container, getAllByTestId, getByTestId } = renderCard(C, makeCard(type));
    expect(getAllByTestId("push-pin")).toHaveLength(1);
    expect(getByTestId("source-indicator")).toBeInTheDocument();
    expect((container.firstChild as HTMLElement).getAttribute("data-paper-style")).toBe(
      paperStyleForType(type),
    );
  });

  it("unpinned ghost cards (rendered as cards) have no pin; pinned ones do", () => {
    const ghost = renderCard(DocumentCard, makeCard("document", { is_ghost: true }));
    expect(ghost.queryByTestId("push-pin")).toBeNull();
    ghost.unmount();
    const pinned = renderCard(DocumentCard, makeCard("document", { is_ghost: false }));
    expect(pinned.getByTestId("push-pin")).toBeInTheDocument();
  });

  it("GhostCard renders no push pin", () => {
    const { queryByTestId } = render(<GhostCard card={makeCard("person", { is_ghost: true })} />);
    expect(queryByTestId("push-pin")).toBeNull();
  });

  it("written-note card differs from a Sticky_Note in shape, colour and font, and keeps label and source", () => {
    const { container, getByText, getByTestId } = renderCard(QuestionCard, makeCard("question"));
    const root = container.firstChild as HTMLElement;
    const css = paperStyleCss("written_note");
    expect(css.clipPath).toBeTruthy(); // sticky note is a plain square
    expect(WRITTEN_NOTE_PAPER.toLowerCase()).not.toBe(STICKY_NOTE_PAPER.toLowerCase());
    expect(css.fontFamily).not.toBe(TYPOGRAPHY.stickyNote);
    expect(root.style.fontFamily.replace(/"/g, "'")).toBe(FONT_STACKS.handwriting);
    expect(getByText("QUESTION")).toBeInTheDocument();
    expect(getByTestId("source-indicator")).toBeInTheDocument();
  });

  it("keeps the turning-point stamp wording", () => {
    const { getByText } = renderCard(EventCard, makeCard("event", { is_turning_point: true }));
    expect(getByText("TURNING POINT")).toHaveAttribute("title", "Possible turning point");
  });

  it("keeps existing COLORS keys and defines the board theme", () => {
    for (const k of ["boardBackground", "corkSurface", "redAccent", "agedPaper", "lightPaper", "grey", "amber"])
      expect(COLORS).toHaveProperty(k);
    expect(BOARD_THEME.corkTexture).toContain("cork-texture");
  });

  it("ink colours reach 4.5:1 on every card paper", () => {
    const papers = [COLORS.agedPaper, COLORS.lightPaper, WRITTEN_NOTE_PAPER];
    for (const p of papers)
      for (const ink of Object.values(INK)) expect(contrastRatio(ink, p)).toBeGreaterThanOrEqual(4.5);
  });

  it("decorative transition is disabled under reduced motion", () => {
    expect(decorativeTransition(true)).toBe("none");
    expect(decorativeTransition(false)).not.toBe("none");
  });
});
