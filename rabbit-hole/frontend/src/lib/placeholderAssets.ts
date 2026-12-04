// Only statically imported, bundled assets are registered here, so the board
// never requests a placeholder image from a remote host.
import silhouette from "../../assets/placeholder-silhouette.svg";
import logoPlaceholder from "../../assets/placeholder-logo.svg";
import genericPlaceholder from "../../assets/placeholder-generic.svg";

export type PlaceholderKind = "silhouette" | "logo" | "generic";

export const PLACEHOLDER_IMAGES: Record<PlaceholderKind, string> = {
  silhouette,
  logo: logoPlaceholder,
  generic: genericPlaceholder,
};
