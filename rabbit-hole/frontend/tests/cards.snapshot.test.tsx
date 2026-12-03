/**
 * Snapshot tests for all card types (task 17.1).
 * Validates: Requirements 4.3, 4.4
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
import { COLORS } from "../src/components/board/cards/cardStyles";
import type { Card, CardType } from "../src/types";

function makeCard(type: CardType, overrides: Partial<Card> = {}): Card {
  return {
    id: `card-${type}`,
    type,
    title: `Sample ${type} title`,
    body: `Sample ${type} body text.`,
    date: type === "event" || type === "story" ? "2023-05-14" : null,
    source_id: "src-1",
    is_turning_point: false,
    is_ghost: false,
    ...overrides,
  };
}

// Card components only read `data.card`; cast to bypass the full NodeProps shape.
function renderCard(Component: unknown, card: Card) {
  const C = Component as ComponentType<{ data: { card: Card } }>;
  return render(<C data={{ card }} />);
}

const cases: [CardType, unknown][] = [
  ["story", StoryCard],
  ["person", PersonCard],
  ["organization", OrgCard],
  ["event", EventCard],
  ["quote", QuoteCard],
  ["document", DocumentCard],
  ["question", QuestionCard],
];

describe("card snapshots", () => {
  it.each(cases)("renders %s card", (type, Component) => {
    const { container } = renderCard(Component, makeCard(type));
    expect(container.firstChild).toMatchSnapshot();
  });

  it("event card displays its date", () => {
    const { getByText } = renderCard(EventCard, makeCard("event"));
    expect(getByText("2023-05-14")).toBeInTheDocument();
  });

  describe("turning point event card", () => {
    it("renders without amber glow when not a turning point", () => {
      const { container, queryByText } = renderCard(EventCard, makeCard("event"));
      expect(queryByText("TURNING POINT")).toBeNull();
      expect((container.firstChild as HTMLElement).style.boxShadow).not.toContain("217, 164, 65");
      expect(container.firstChild).toMatchSnapshot();
    });

    it("renders with amber glow and stamp when a turning point", () => {
      const { container, getByText } = renderCard(
        EventCard,
        makeCard("event", { is_turning_point: true }),
      );
      expect(getByText("TURNING POINT")).toBeInTheDocument();
      const shadow = (container.firstChild as HTMLElement).style.boxShadow;
      // jsdom may normalise #D9A441 to rgb(); accept either form.
      expect(
        shadow.toLowerCase().includes(COLORS.amber.toLowerCase()) ||
          shadow.includes("217, 164, 65"),
      ).toBe(true);
      expect(container.firstChild).toMatchSnapshot();
    });
  });
});
