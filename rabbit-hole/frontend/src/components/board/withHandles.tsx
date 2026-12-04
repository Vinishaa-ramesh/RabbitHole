/**
 * withHandles — adds the "push pin" connection handles React Flow needs.
 *
 * Without handles React Flow cannot attach edges (warning #008, "Couldn't
 * create edge for source handle id: null") and users cannot drag a new
 * connection between cards. A source and a target handle sit together at the
 * top centre of the card, like a pin; the board uses connectionMode="loose"
 * so either handle can start or end a connection.
 */

import type { ComponentType } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";

const pinStyle = {
  top: 6,
  left: "50%",
  width: 10,
  height: 10,
  background: "#B33A35",
  border: "1px solid #7a2420",
  transform: "translate(-50%, 0)",
} as const;

export function withHandles<P extends NodeProps>(Inner: ComponentType<P>) {
  function WithHandles(props: P) {
    return (
      <>
        <Handle type="target" position={Position.Top} style={pinStyle} />
        <Inner {...props} />
        <Handle type="source" position={Position.Top} style={pinStyle} />
      </>
    );
  }
  WithHandles.displayName = `withHandles(${Inner.displayName ?? Inner.name ?? "Card"})`;
  return WithHandles;
}
