/**
 * Test harness that replaces the React Flow canvas with a thin stand-in so the
 * real Board component can be driven in jsdom (which has no layout or pointer
 * geometry for d3-drag). The stand-in renders every node through the Board's
 * own `nodeTypes` and exposes the Board's real drag callbacks, so Board logic
 * (commit-on-drop, Escape cancel via remount, pane double-click) runs unmodified.
 */
import { useEffect } from "react";

export interface FlowHarness {
  /** Props most recently passed to <ReactFlow> by the Board. */
  props: any;
  /** Number of times the canvas has mounted (a key change remounts it). */
  mounts: number;
}

export function makeFlowMock(actual: any, h: FlowHarness) {
  function ReactFlow(props: any) {
    h.props = props;
    useEffect(() => {
      h.mounts += 1;
    }, []);
    useEffect(() => {
      props.onInit?.({ screenToFlowPosition: (p: { x: number; y: number }) => p });
    }, []);
    return (
      <div className="react-flow__pane" data-testid="flow-pane">
        {props.nodes.map((n: any) => {
          const Type = props.nodeTypes[n.type];
          return (
            <div
              key={n.id}
              className="react-flow__node"
              tabIndex={0}
              data-id={n.id}
              data-testid={`node-${n.id}`}
              data-pos={JSON.stringify(n.position)}
              onDoubleClick={(e) => props.onNodeDoubleClick?.(e, n)}
            >
              <Type id={n.id} type={n.type} data={n.data} selected={false} />
            </div>
          );
        })}
      </div>
    );
  }
  return {
    ...actual,
    ReactFlow,
    Handle: () => null,
    Controls: () => null,
    MiniMap: () => null,
  };
}
