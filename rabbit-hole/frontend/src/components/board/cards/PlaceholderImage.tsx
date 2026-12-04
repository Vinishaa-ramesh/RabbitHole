import { PLACEHOLDER_IMAGES, type PlaceholderKind } from "../../../lib/placeholderAssets";
import type { CardType } from "../../../types";

/** Silhouette for people, logo placeholder for organisations, generic otherwise. */
export function placeholderKindForType(type: CardType): PlaceholderKind {
  if (type === "person") return "silhouette";
  if (type === "organization") return "logo";
  return "generic";
}

const ALT: Record<PlaceholderKind, string> = {
  silhouette: "Placeholder silhouette: no verified image available",
  logo: "Placeholder logo: no verified image available",
  generic: "Placeholder image: no verified image available",
};

export function PlaceholderImage({ type }: { type: CardType }) {
  const kind = placeholderKindForType(type);
  return (
    <img
      data-testid="placeholder-image"
      data-placeholder-kind={kind}
      src={PLACEHOLDER_IMAGES[kind]}
      alt={ALT[kind]}
      draggable={false}
      style={{ width: "100%", height: 56, objectFit: "contain", display: "block", marginBottom: 6, opacity: 0.8 }}
    />
  );
}
