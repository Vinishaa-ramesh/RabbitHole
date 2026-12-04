/**
 * Board — wood frame, cork surface and a transparent React Flow canvas.
 * Derives nodes/edges from the Zustand store. Drags (cards, notes) commit to the store only on drop; Escape cancels via a remount.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import {
  ReactFlow,
  Controls,
  MiniMap,
  type Node,
  type Edge,
  type Connection,
  type NodeProps,
  type ReactFlowInstance,
  type Viewport,
  ConnectionMode,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import {
  useSessionStore,
  selectDimmedCardIds,
  ATTACHED_NOTE_DEFAULT_OFFSET,
} from "../../store/sessionStore";
import { StringEdge } from "./StringEdge";
import { UserStringEdge } from "./UserStringEdge";
import { StoryCard } from "./cards/StoryCard";
import { PersonCard } from "./cards/PersonCard";
import { OrgCard } from "./cards/OrgCard";
import { EventCard } from "./cards/EventCard";
import { QuoteCard } from "./cards/QuoteCard";
import { DocumentCard } from "./cards/DocumentCard";
import { QuestionCard } from "./cards/QuestionCard";
import { StickyNote } from "./StickyNote";
import OverheadLight from "../OverheadLight";
import AmbientDarkLayer from "../AmbientDarkLayer";
import { autoLayout, deriveEdgeEndpoints } from "../../lib/boardDerivation";
import { withHandles } from "./withHandles";
import { FileDrawer } from "../FileDrawer";
import { CategoryPrompt } from "./CategoryPrompt";
import { ColourLegend } from "./ColourLegend";
import type { Card, StringLink, RelationshipCategory } from "../../types";
import { COLORS } from "./cards/cardStyles";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import corkTexture from "../../../assets/cork-texture.webp";
import woodFrame from "../../../assets/wood-frame.webp";

interface BoardActions {
  addNote(cardId: string): void;
}
const BoardActionsContext = createContext<BoardActions>({ addNote: () => {} });

const actionButton: React.CSSProperties = {
  fontSize: 10,
  padding: "1px 6px",
  cursor: "pointer",
  fontFamily: "sans-serif",
};

/** Wraps a card with pin handles and the per-card "Add note" control. */
function card(Inner: unknown) {
  const WithHandles = withHandles(Inner as ComponentType<NodeProps>);
  function CardNode(props: NodeProps) {
    const actions = useContext(BoardActionsContext);
    const id = props.id;
    const solo = useSessionStore((st) => st.soloHighlightCardId === id);
    return (
      <div
        data-solo-highlight={solo ? "true" : undefined}
        style={{
          position: "relative",
          ...(solo ? { outline: "3px solid #ffd54a", outlineOffset: 3, borderRadius: 4, boxShadow: "0 0 14px 2px rgba(255,213,74,0.7)" } : {}),
        }}
      >
        <WithHandles {...props} />
        <div className="nodrag" style={{ position: "absolute", left: 0, right: 0, top: "100%", display: "flex", gap: 4, marginTop: 2 }}>
          <button
            type="button"
            aria-label="Add note"
            style={actionButton}
            onClick={(e) => { e.stopPropagation(); actions.addNote(id); }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            Add note
          </button>
        </div>
      </div>
    );
  }
  return CardNode;
}

const nodeTypes = {
  storyCard: card(StoryCard),
  personCard: card(PersonCard),
  orgCard: card(OrgCard),
  eventCard: card(EventCard),
  quoteCard: card(QuoteCard),
  documentCard: card(DocumentCard),
  questionCard: card(QuestionCard),
  stickyNoteNode: StickyNote,
};

const edgeTypes = {
  stringEdge: StringEdge,
  userStringEdge: UserStringEdge,
};

const NOTE_PREFIX = "note:";
const DRAFT_ID = "draft-note";
const ARROW_KEYS: Record<string, { x: number; y: number }> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

function cardTypeToNodeType(c: Card): keyof typeof nodeTypes {
  if (c.is_ghost) return "documentCard"; // ghost rendered separately
  const map: Record<string, keyof typeof nodeTypes> = {
    story: "storyCard",
    person: "personCard",
    organization: "orgCard",
    event: "eventCard",
    quote: "quoteCard",
    document: "documentCard",
    question: "questionCard",
  };
  return map[c.type] ?? "documentCard";
}

/** Delay before a single click opens the drawer, so a double-click can cancel it. */
export const DRAWER_OPEN_DELAY_MS = 220;

function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable === true || el.closest?.("[contenteditable]") != null;
}

type Draft = { cardId: string | null; position: { x: number; y: number } };

export interface BoardProps {
  /**
   * Increment to ask the board to open a draft free note at a free spot in the
   * visible area (used by the toolbar "Add note" button). 0 means no request.
   */
  addNoteRequest?: number;
  /** Centre the board on a card; a new nonce re-centres even for the same card. */
  focusRequest?: { cardId: string; nonce: number } | null;
}

export function Board({ addNoteRequest = 0, focusRequest = null }: BoardProps = {}) {
  const cards = useSessionStore((s) => s.cards);
  const links = useSessionStore((s) => s.links);
  const notes = useSessionStore((s) => s.notes);
  const dragCard = useSessionStore((s) => s.dragCard);
  const moveNote = useSessionStore((s) => s.moveNote);
  const addFreeNote = useSessionStore((s) => s.addFreeNote);
  const addAttachedNote = useSessionStore((s) => s.addAttachedNote);
  const drawUserLink = useSessionStore((s) => s.drawUserLink);
  const toggleSpotlight = useSessionStore((s) => s.toggleSpotlight);
  const toggleSoloHighlight = useSessionStore((s) => s.toggleSoloHighlight);
  const dimmedIds = useSessionStore(selectDimmedCardIds);
  const reducedMotion = useReducedMotion();

  const [drawerCard, setDrawerCard] = useState<Card | null>(null);
  const [drawerLink, setDrawerLink] = useState<StringLink | null>(null);
  const [pendingConnection, setPendingConnection] = useState<{ source: string; target: string } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  // Bumped to remount the canvas at last committed positions when a drag is cancelled.
  const [dragEpoch, setDragEpoch] = useState(0);
  const draggingRef = useRef<string | null>(null);
  const viewportRef = useRef<Viewport | undefined>(undefined);
  const flowRef = useRef<ReactFlowInstance | null>(null);

  const pendingDrawerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelPendingDrawer = useCallback(() => {
    if (pendingDrawerRef.current !== null) {
      clearTimeout(pendingDrawerRef.current);
      pendingDrawerRef.current = null;
    }
  }, []);
  useEffect(() => cancelPendingDrawer, [cancelPendingDrawer]);

  // Track the plain "s" key for S+click SoloHighlight.
  const sHeldRef = useRef(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "s" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      sHeldRef.current = true;
    };
    const up = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "s") sHeldRef.current = false;
    };
    const blur = () => { sHeldRef.current = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  // Escape cancels an in-progress drag without touching the store.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || draggingRef.current === null) return;
      draggingRef.current = null;
      setDragEpoch((n) => n + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Toolbar "Add note": open a draft free note near the top-left of the visible
  // area, stepped diagonally per existing note so drafts do not stack exactly.
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handledRequestRef = useRef(addNoteRequest);
  useEffect(() => {
    if (addNoteRequest === handledRequestRef.current) return;
    handledRequestRef.current = addNoteRequest;
    if (addNoteRequest <= 0) return;
    const step = (useSessionStore.getState().notes.size % 8) * 28;
    const rect = containerRef.current?.getBoundingClientRect();
    const flow = flowRef.current;
    const screen = { x: (rect?.left ?? 0) + 80 + step, y: (rect?.top ?? 0) + 80 + step };
    setDraft({ cardId: null, position: flow ? flow.screenToFlowPosition(screen) : screen });
  }, [addNoteRequest]);

  // Cards without a stored position get a collision-free slot.
  const layout = useMemo(() => autoLayout(Array.from(cards.values())), [cards]);

  // Search selection: centre the viewport on the requested card.
  const handledFocusRef = useRef<number>(0);
  useEffect(() => {
    if (!focusRequest || focusRequest.nonce === handledFocusRef.current) return;
    handledFocusRef.current = focusRequest.nonce;
    const flow = flowRef.current;
    if (!flow || typeof flow.setCenter !== "function") return;
    const c = useSessionStore.getState().cards.get(focusRequest.cardId);
    if (!c) return;
    const node = flow.getNode?.(focusRequest.cardId);
    const pos = node?.position ?? layout.get(c.id) ?? { x: 0, y: 0 };
    const w = node?.measured?.width ?? 220;
    const hgt = node?.measured?.height ?? 120;
    flow.setCenter(pos.x + w / 2, pos.y + hgt / 2, {
      zoom: flow.getZoom?.() ?? 1,
      duration: reducedMotion ? 0 : 250,
    });
  }, [focusRequest, layout, reducedMotion]);

  const nodes: Node[] = [];
  cards.forEach((c) => {
    nodes.push({
      id: c.id,
      type: cardTypeToNodeType(c),
      position: layout.get(c.id) ?? { x: 0, y: 0 },
      data: { card: c },
      style: dimmedIds.has(c.id) ? { opacity: 0.25, transition: reducedMotion ? "none" : "opacity 0.2s" } : { opacity: 1 },
    });
  });
  notes.forEach((n) => {
    const base = n.card_id ? layout.get(n.card_id) : undefined;
    const position =
      n.card_id && base
        ? { x: base.x + (n.offset?.x ?? 0), y: base.y + (n.offset?.y ?? 0) }
        : n.position;
    nodes.push({
      id: NOTE_PREFIX + n.id,
      type: "stickyNoteNode",
      position,
      zIndex: 10,
      data: { noteId: n.id, text: n.text },
    });
  });
  if (draft) {
    nodes.push({
      id: DRAFT_ID,
      type: "stickyNoteNode",
      position: draft.position,
      zIndex: 20,
      draggable: false,
      data: {
        noteId: DRAFT_ID,
        text: "",
        draft: true,
        onDraftCommit: (text: string) => {
          if (draft.cardId) addAttachedNote(text, draft.cardId);
          else addFreeNote(text, draft.position);
          setDraft(null);
        },
        onDraftCancel: () => setDraft(null),
      },
    });
  }

  const endpoints = deriveEdgeEndpoints(cards, links);

  const edges: Edge[] = Array.from(links.values()).map((link) => ({
    id: link.id,
    source: link.source_card_id,
    target: link.target_card_id,
    type: link.is_user_guess ? "userStringEdge" : "stringEdge",
    label: link.label,
    ariaLabel: link.is_user_guess ? undefined : `${link.category ?? "uncategorised"} relationship`,
    data: { link, endpoints: endpoints.get(link.id) },
  }));

  const onConnect = useCallback((connection: Connection) => {
    if (connection.source && connection.target) {
      setPendingConnection({ source: connection.source, target: connection.target });
    }
  }, []);

  const onPromptSubmit = useCallback(
    (label: string, category: RelationshipCategory | null) => {
      if (pendingConnection) {
        drawUserLink(pendingConnection.source, pendingConnection.target, label, category);
      }
      setPendingConnection(null);
    },
    [drawUserLink, pendingConnection]
  );

  const onNodeDragStart = useCallback((_: unknown, node: Node) => {
    cancelPendingDrawer();
    draggingRef.current = node.id;
  }, [cancelPendingDrawer]);

  const commitPosition = useCallback(
    (id: string, position: { x: number; y: number }) => {
      if (id === DRAFT_ID) return;
      if (id.startsWith(NOTE_PREFIX)) moveNote(id.slice(NOTE_PREFIX.length), position);
      else dragCard(id, position);
    },
    [dragCard, moveNote]
  );

  const onNodeDragStop = useCallback(
    (_: unknown, node: Node) => {
      if (draggingRef.current === null) return; // cancelled with Escape
      draggingRef.current = null;
      commitPosition(node.id, node.position);
    },
    [commitPosition]
  );

  // Keyboard move (Req 8.19): an arrow key on a focused node commits one
  // discrete move. React Flow's own arrow-key move only changes its internal
  // copy and never reaches the store, so the position would be lost on re-render.
  const onContainerKeyDown = (e: React.KeyboardEvent) => {
    const dir = ARROW_KEYS[e.key];
    const el = e.target as HTMLElement;
    if (!dir || !el.classList?.contains("react-flow__node")) return; // ignore text fields and buttons
    const node = nodes.find((n) => n.id === el.getAttribute("data-id"));
    if (!node) return;
    e.preventDefault();
    const step = e.shiftKey ? 20 : 5;
    commitPosition(node.id, { x: node.position.x + dir.x * step, y: node.position.y + dir.y * step });
  };

  const onNodeClick = useCallback(
    (e: React.MouseEvent, node: Node) => {
      const c = cards.get(node.id);
      if (!c) return;
      if (sHeldRef.current) {
        cancelPendingDrawer();
        toggleSoloHighlight(c.id);
        return;
      }
      cancelPendingDrawer();
      // Second (or later) click of a double-click: never open the drawer.
      if (e.detail > 1) return;
      pendingDrawerRef.current = setTimeout(() => {
        pendingDrawerRef.current = null;
        const latest = useSessionStore.getState().cards.get(c.id);
        if (latest) setDrawerCard(latest);
      }, DRAWER_OPEN_DELAY_MS);
    },
    [cards, cancelPendingDrawer, toggleSoloHighlight]
  );

  const onNodeDoubleClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      cancelPendingDrawer();
      if (cards.has(node.id)) toggleSpotlight(node.id);
    },
    [cards, toggleSpotlight, cancelPendingDrawer]
  );

  const onEdgeClick = useCallback(
    (_: React.MouseEvent, edge: Edge) => {
      const link = links.get(edge.id);
      if (link) setDrawerLink(link);
    },
    [links]
  );

  // Double-click on empty canvas starts a draft free note (committed on blur if non-empty).
  const onContainerDoubleClick = useCallback((e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (!target.closest?.(".react-flow__pane") || target.closest(".react-flow__node, .react-flow__edge")) return;
    const flow = flowRef.current;
    const position = flow
      ? flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })
      : { x: e.clientX, y: e.clientY };
    setDraft({ cardId: null, position });
  }, []);

  const actions = useMemo<BoardActions>(
    () => ({
      addNote: (cardId) => {
        const base = layout.get(cardId) ?? { x: 0, y: 0 };
        setDraft({
          cardId,
          position: { x: base.x + ATTACHED_NOTE_DEFAULT_OFFSET.x, y: base.y + ATTACHED_NOTE_DEFAULT_OFFSET.y },
        });
      },
    }),
    [layout]
  );

  return (
    <BoardActionsContext.Provider value={actions}>
      <div
        data-testid="board"
        ref={containerRef}
        onDoubleClick={onContainerDoubleClick}
        onKeyDown={onContainerKeyDown}
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          boxSizing: "border-box",
          background: COLORS.boardBackground,
          backgroundImage: `url(${woodFrame})`,
          backgroundSize: "cover",
          padding: 14,
        }}
      >
        <div
          data-testid="board-cork"
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            overflow: "hidden",
            backgroundColor: COLORS.corkSurface,
            backgroundImage: `url(${corkTexture})`,
            backgroundSize: "512px",
            boxShadow: "inset 0 0 18px rgba(0,0,0,0.7)",
          }}
        >
          <AmbientDarkLayer />
          <ReactFlow
            key={dragEpoch}
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onInit={(inst) => { flowRef.current = inst; }}
            onMoveEnd={(_, vp) => { viewportRef.current = vp; }}
            onConnect={onConnect}
            onNodeDragStart={onNodeDragStart}
            onNodeDragStop={onNodeDragStop}
            onNodeClick={onNodeClick}
            onNodeDoubleClick={onNodeDoubleClick}
            onEdgeClick={onEdgeClick}
            zoomOnDoubleClick={false}
            connectionMode={ConnectionMode.Loose}
            fitView={viewportRef.current === undefined}
            defaultViewport={viewportRef.current}
            style={{ background: "transparent" }}
          >
            <Controls />
            <MiniMap style={{ background: COLORS.corkSurface }} nodeColor={() => COLORS.agedPaper} maskColor={COLORS.boardBackground} />
          </ReactFlow>
          <OverheadLight />
          <ColourLegend />
        </div>
        {pendingConnection && (
          <CategoryPrompt onSubmit={onPromptSubmit} onCancel={() => setPendingConnection(null)} />
        )}

        {(drawerCard || drawerLink) && (
          <FileDrawer
            card={drawerCard ?? undefined}
            link={drawerLink ?? undefined}
            onClose={() => { setDrawerCard(null); setDrawerLink(null); }}
          />
        )}
      </div>
    </BoardActionsContext.Provider>
  );
}
