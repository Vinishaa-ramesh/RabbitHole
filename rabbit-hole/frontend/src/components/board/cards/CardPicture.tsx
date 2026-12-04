import { useEffect, useState } from "react";
import { PlaceholderImage } from "./PlaceholderImage";
import { INK } from "./cardStyles";
import type { Card } from "../../../types";
import { apiUrl } from "../../../lib/api";

/** The only non-bundled image URL the board may request. */
export function cardImageUrl(imageId: string): string {
  return apiUrl(`/images/${encodeURIComponent(imageId)}`);
}

/**
 * Backend-served Card_Image with illustrative alt text and a credit caption,
 * or a bundled placeholder. A load error drops only the image; the rest of the
 * card stays visible.
 */
export function CardPicture({ card }: { card: Card }) {
  const imageId = card.image?.image_id;
  const [failedId, setFailedId] = useState<string | null>(null);
  useEffect(() => setFailedId(null), [imageId]);

  if (!card.image || !imageId || failedId === imageId) {
    return <PlaceholderImage type={card.type} />;
  }
  const { entity_name, credit } = card.image;
  return (
    <figure style={{ margin: "0 0 6px" }}>
      <img
        data-testid="card-image"
        src={cardImageUrl(imageId)}
        alt={`${entity_name} (illustrative image)`}
        draggable={false}
        onError={() => setFailedId(imageId)}
        style={{ width: "100%", maxHeight: 90, objectFit: "cover", display: "block" }}
      />
      <figcaption style={{ fontSize: 8, color: INK.label, fontFamily: "monospace", marginTop: 2 }}>
        {credit}
      </figcaption>
    </figure>
  );
}
