/**
 * Board — React Flow wrapper. Derives nodes/edges from Zustand store.
 */

import { useCallback, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  type Node,
  type Edge,
  type Connection,
  type NodeChange,
  type EdgeChange,
  applyNodeChanges,
  applyEdgeChanges,
  BackgroundVariant,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { useSessionStore, selectDimmedCardIds } from "../../store/sessionStore";
import { StringEdge } from "./StringEdge";
import { UserStringEdge } from "./UserStringEdge";
import { StoryCard } from "./cards/StoryCard";
import { PersonCard } from "./cards/PersonCard";
import { OrgCard } from "./cards/OrgCard";
import { EventCard } from "./cards/EventCard";
import { QuoteCard } from "./cards/QuoteCard";
import { DocumentCard } from "./cards/DocumentCard";
import { QuestionCard } from "./cards/QuestionCard";
import { GhostCard } from "./cards/GhostCard";
import { deriveEdgeEndpoints } from "../../lib/boardDerivation";
import { FileDrawer } from "../FileDrawer";
import type { Card, StringLink } from "../../types";
import { COLORS } from "./cards/cardStyles";

const nodeTypes = {
  storyCard: StoryCard,
  personCard: PersonCard,
  orgCard: OrgCard,
  eventCard: EventCard,
  quoteCard: QuoteCard,
  documentCard: DocumentCard,
  questionCard: QuestionCard,
};

const edgeTypes = {
  stringEdge: StringEdge,
  userStringEdge: UserStringEdge,
};

function cardTypeToNodeType(card: Card): keyof typeof nodeTypes {
  if (card.is_ghost) return "documentCard"; // ghost rendered separately
  const map: Record<string, keyof typeof nodeTypes> = {
    story: "storyCard",
    person: "personCard",
    organization: "orgCard",
    event: "eventCard",
    quote: "quoteCard",
    document: "documentCard",
    question: "questionCard",
  };
  return map[card.type] ?? "documentCard";
}

export function Board() {
  const cards = useSessionStore((s) => s.cards);
  const links = useSessionStore((s) => s.links);
  const dragCard = useSessionStore((s) => s.dragCard);
  const drawUserLink = useSessionStore((s) => s.drawUserLink);
  const toggleSpotlight = useSessionStore((s) => s.toggleSpotlight);
  const dimmedIds = useSessionStore(selectDimmedCardIds);

  const [drawerCard, setDrawerCard] = useState<Card | null>(null);
  const [drawerLink, setDrawerLink] = useState<StringLink | null>(null);

  const nodes: Node[] = Array.from(cards.values()).map((card) => ({
    id: card.id,
    type: cardTypeToNodeType(card),
    position: card.position ?? { x: 0, y: 0 },
    data: { card },
    style: dimmedIds.has(card.id) ? { opacity: 0.25, transition: "opacity 0.2s" } : { opacity: 1 },
  }));

  const endpoints = deriveEdgeEndpoints(cards, links);

  const edges: Edge[] = Array.from(links.values()).map((link) => ({
    id: link.id,
    source: link.source_card_id,
    target: link.target_card_id,
    type: link.is_user_guess ? "userStringEdge" : "stringEdge",
    label: link.label,
    data: { link, endpoints: endpoints.get(link.id) },
  }));

  const onConnect = useCallback(
    (connection: Connection) => {
      const label = window.prompt("Describe this connection:") ?? "related to";
      if (connection.source && connection.target) {
        drawUserLink(connection.source, connection.target, label);
      }
    },
    [drawUserLink]
  );

  const onNodeDragStop = useCallback(
    (_: React.MouseEvent, node: Node) => {
      dragCard(node.id, node.position);
    },
    [dragCard]
  );

  const onNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      const card = cards.get(node.id);
      if (card) setDrawerCard(card);
    },
    [cards]
  );

  const onNodeDoubleClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      toggleSpotlight(node.id);
    },
    [toggleSpotlight]
  );

  const onEdgeClick = useCallback(
    (_: React.MouseEvent, edge: Edge) => {
      const link = links.get(edge.id);
      if (link) setDrawerLink(link);
    },
    [links]
  );

  return (
    <div style={{ width: "100%", height: "100%", background: COLORS.boardBackground }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onConnect={onConnect}
        onNodeDragStop={onNodeDragStop}
        onNodeClick={onNodeClick}
        onNodeDoubleClick={onNodeDoubleClick}
        onEdgeClick={onEdgeClick}
        fitView
        style={{ background: COLORS.boardBackground }}
      >
        <Background color={COLORS.corkSurface} variant={BackgroundVariant.Dots} gap={24} size={1} />
        <Controls />
        <MiniMap nodeColor={() => COLORS.agedPaper} maskColor={COLORS.boardBackground} />
      </ReactFlow>

      {(drawerCard || drawerLink) && (
        <FileDrawer
          card={drawerCard ?? undefined}
          link={drawerLink ?? undefined}
          onClose={() => { setDrawerCard(null); setDrawerLink(null); }}
        />
      )}
    </div>
  );
}
