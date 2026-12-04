import type { CSSProperties, ReactNode } from "react";
import { PushPin } from "../PushPin";
import { SourceIndicator } from "./SourceIndicator";
import { CardPicture } from "./CardPicture";
import { baseCardStyle, decorativeTransition, tiltForId, COLORS } from "./cardStyles";
import { paperStyleForType } from "../../../lib/paperStyle";
import { useReducedMotion } from "../../../hooks/useReducedMotion";
import type { Card } from "../../../types";

interface CardShellProps {
  card: Card;
  bg: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Common paper frame for every card type: paper style by card type, push pin
 * (omitted for unpinned ghost cards, which keep their ghost styling) and the
 * source indicator.
 */
export function CardShell({ card, bg, style, children }: CardShellProps) {
  const reduced = useReducedMotion();
  const paper = paperStyleForType(card.type);
  const ghost = card.is_ghost;
  const ghostStyle: CSSProperties = ghost
    ? { opacity: 0.5, border: `2px dashed ${COLORS.grey}` }
    : {};
  return (
    <div
      data-paper-style={paper}
      style={{
        ...baseCardStyle(tiltForId(card.id), bg, paper),
        transition: decorativeTransition(reduced),
        ...style,
        ...ghostStyle,
      }}
    >
      {!ghost && <PushPin />}
      <CardPicture card={card} />
      {children}
      <SourceIndicator card={card} />
    </div>
  );
}
