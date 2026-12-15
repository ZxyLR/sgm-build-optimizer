# Semantic holographic sheets

The gallery and OC workbench build the same pixel-aligned PNG, four 720 × 960 quadrants in a 1440 × 1920 sheet:

| Tile | Encoded data |
| --- | --- |
| Upper left | Original composite, with its actual alpha and localized print. |
| Upper right | Linear grayscale, near = white. The diamond window is recessed. Rails, plates, badges, skulls and portrait use separate heights. |
| Lower left | OpenGL +Y tangent-space unit normals. Derivatives are taken on the float height within a visible part, never across the transparent contour or a part boundary. |
| Lower right | R = reflective material coverage; G = rigid mounting class (0, 90, 178, 255); B = protected ink. A = 255. |

The exact supplied Mekastar comparison sheet, `data/gbuffer/mekaStar.png`, remains available under the existing stock Chinese gating. Its Q1 and printed labels are never substituted for a translated or customized card. Unregistered Mekastar layouts retain only their approximate region controls. Other unreviewed official portraits and custom artwork still use silhouette and internal-contour estimates. See the authored pilot below. These are single-view 2.5D approximations, not reconstructed meshes or individually authored depth maps. Inset illustrations keep the card frame in front. The exploding-layer atlas is an independent diagnostic, not a 2×2 sheet.

The v161 touch/low-precision path continues to keep color coordinates fixed while lighting, foil and card rotation update. The 2×2 and 2D export, preview, and front-only GIF use the same source sheet.

## Authored portrait pilot

The two acceptance cards test different things. Mekastar is the exact supplied reference; when its stock artwork is registered, the reference portrait geometry can also light the dynamically localized print. The original full 2×2 sheet remains available separately. Crimson Cyclone does not reuse Mekastar geometry: it has painted-to-art part contours, an explicit rear-to-front order, and shaped depth for the sleeve, palm, fingers, thumb, lower glove and body. The authoring data uses the source cutout's coordinates, not viewport pixels. OpenGL normals are evaluated on the same visible surface as the depth; the tangent calculation does not borrow samples from the adjacent finger.

This is a single-camera surface reconstruction pilot, not a hidden-surface mesh or evidence that the rest of the roster is authored. New cards require their own segmentation, depth order and close-up lighting review. Do not substitute a passing alpha/encoding test for visual approval.
