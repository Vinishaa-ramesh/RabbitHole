/**
 * Card pictures (task 6.3).
 * Feature: detective-board-redesign
 * Property 21: Card pictures request only Backend-served or bundled images
 * Property 22: Card text remains visible when its picture fails to load
 * Validates: Requirements 3.9, 3.10, 3.11, 3.12, 3.14, 11.7
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";
import * as fc from "fast-check";
import type { ComponentType } from "react";
import { PersonCard } from "../src/components/board/cards/PersonCard";
import { OrgCard } from "../src/components/board/cards/OrgCard";
import { StoryCard } from "../src/components/board/cards/StoryCard";
import { EventCard } from "../src/components/board/cards/EventCard";
import { DocumentCard } from "../src/components/board/cards/DocumentCard";
import { cardImageUrl } from "../src/components/board/cards/CardPicture";
import { PLACEHOLDER_IMAGES } from "../src/lib/placeholderAssets";
import type { Card, CardImage, CardType } from "../src/types";

const RUNS = { numRuns: 100 };

const CASES: [CardType, unknown][] = [
  ["person", PersonCard],
  ["organization", OrgCard],
  ["story", StoryCard],
  ["event", EventCard],
  ["document", DocumentCard],
];

const PLACEHOLDER_ALT: Record<CardType, string> = {
  person: "Placeholder silhouette: no verified image available",
  organization: "Placeholder logo: no verified image available",
  story: "Placeholder image: no verified image available",
  event: "Placeholder image: no verified image available",
  document: "Placeholder image: no verified image available",
  quote: "Placeholder image: no verified image available",
  question: "Placeholder image: no verified image available",
};

const word = (prefix: string) =>
  fc.stringMatching(/^[a-z0-9]{4,12}$/).map((s) => prefix + s);

const typeArb = fc.constantFrom(...CASES.map(([t]) => t));
const imageArb: fc.Arbitrary<CardImage> = fc.record({
  image_id: fc.stringMatching(/^[A-Za-z0-9_-]{1,24}$/),
  kind: fc.constantFrom("photo" as const, "logo" as const),
  entity_name: word("Ent"),
  credit: word("Credit"),
  licence: fc.constant(null),
  source_page_url: fc.constant("https://commons.example.org/page"),
  origin_url: fc.constant("https://upload.example.org/pic.jpg"),
  retrieved_at: fc.constant("2024-01-01T00:00:00Z"),
});

function makeCard(type: CardType, title: string, body: string, image: CardImage | null): Card {
  return {
    id: `card-${type}`, type, title, body, date: null, source_id: "src-1",
    is_turning_point: false, is_ghost: false, image,
  };
}
const componentFor = (type: CardType) =>
  CASES.find(([t]) => t === type)![1] as ComponentType<{ data: { card: Card } }>;

const cardArb = fc
  .record({
    type: typeArb,
    t: word("Title"),
    b: word("Body"),
    image: fc.option(imageArb, { nil: null }),
  })
  .map(({ type, t, b, image }) => makeCard(type, t, b, image));

const bundled = new Set(Object.values(PLACEHOLDER_IMAGES));
const isAllowedSrc = (src: string) =>
  bundled.has(src) || /^\/images\/[^/]+$/.test(src);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Property 21: card pictures request only Backend-served or bundled images", () => {
  it("issues no fetch/XHR/Image request and uses only /images/{id} or bundled srcs", () => {
    fc.assert(
      fc.property(cardArb, (card) => {
        const fetchSpy = vi.fn();
        const xhrSpy = vi.fn();
        const imageSpy = vi.fn();
        vi.stubGlobal("fetch", fetchSpy);
        vi.stubGlobal("XMLHttpRequest", xhrSpy);
        vi.stubGlobal("Image", imageSpy);

        const C = componentFor(card.type);
        const { container, unmount } = render(<C data={{ card }} />);

        expect(fetchSpy).not.toHaveBeenCalled();
        expect(xhrSpy).not.toHaveBeenCalled();
        expect(imageSpy).not.toHaveBeenCalled();

        const imgs = container.querySelectorAll("img");
        expect(imgs.length).toBeGreaterThan(0);
        imgs.forEach((img) => {
          expect(isAllowedSrc(img.getAttribute("src") ?? "")).toBe(true);
        });
        if (card.image) {
          expect(container.querySelector("img")!.getAttribute("src")).toBe(
            cardImageUrl(card.image.image_id),
          );
        }
        unmount();
        vi.unstubAllGlobals();
      }),
      RUNS,
    );
  });

  it.each(CASES)("%s card with an image: alt text, credit caption, /images src", (type) => {
    const image: CardImage = {
      image_id: "abc123", kind: "photo", entity_name: "Jane Doe", credit: "Photo: Wikimedia / CC BY",
      source_page_url: "https://commons.example.org/p", origin_url: "https://x.example.org/a.jpg",
      retrieved_at: "2024-01-01T00:00:00Z",
    };
    const C = componentFor(type);
    const { getByTestId, getByText } = render(
      <C data={{ card: makeCard(type, "Some title", "Some body", image) }} />,
    );
    const img = getByTestId("card-image");
    expect(img).toHaveAttribute("src", "/images/abc123");
    expect(img.getAttribute("alt")).toContain("Jane Doe");
    expect(img.getAttribute("alt")!.toLowerCase()).toContain("illustrative");
    expect(getByText("Photo: Wikimedia / CC BY")).toBeInTheDocument();
  });

  it.each(CASES)("%s card without an image: bundled placeholder with alt text and no credit", (type) => {
    const C = componentFor(type);
    const { getByTestId, queryByTestId, container } = render(
      <C data={{ card: makeCard(type, "Some title", "Some body", null) }} />,
    );
    const ph = getByTestId("placeholder-image");
    expect(ph).toHaveAttribute("alt", PLACEHOLDER_ALT[type]);
    expect(bundled.has(ph.getAttribute("src")!)).toBe(true);
    expect(queryByTestId("card-image")).toBeNull();
    expect(container.querySelector("figcaption")).toBeNull();
  });
});

describe("Property 22: card text remains visible when its picture fails to load", () => {
  it("keeps title and body after an error event on the card image", () => {
    fc.assert(
      fc.property(cardArb, (card) => {
        const C = componentFor(card.type);
        const { container, getByTestId, queryByTestId, unmount } = render(<C data={{ card }} />);
        const target = card.image ? getByTestId("card-image") : getByTestId("placeholder-image");
        fireEvent.error(target);

        const text = container.textContent ?? "";
        expect(text).toContain(card.title);
        expect(text).toContain(card.body);
        // A failed Card_Image falls back to the placeholder.
        if (card.image) {
          expect(queryByTestId("card-image")).toBeNull();
          expect(getByTestId("placeholder-image")).toHaveAttribute("alt", PLACEHOLDER_ALT[card.type]);
        }
        unmount();
      }),
      RUNS,
    );
  });

  it.each(CASES)("%s card: image error shows placeholder and keeps title/body", (type) => {
    const image: CardImage = {
      image_id: "img1", kind: "photo", entity_name: "Acme", credit: "Credit line",
      source_page_url: "https://c.example.org/p", origin_url: "https://x.example.org/a.jpg",
      retrieved_at: "2024-01-01T00:00:00Z",
    };
    const C = componentFor(type);
    const { getByTestId, queryByText, container } = render(
      <C data={{ card: makeCard(type, "Visible Title", "Visible body", image) }} />,
    );
    fireEvent.error(getByTestId("card-image"));
    expect(container.textContent).toContain("Visible Title");
    expect(container.textContent).toContain("Visible body");
    expect(getByTestId("placeholder-image")).toBeInTheDocument();
    expect(queryByText("Credit line")).toBeNull();
  });
});
