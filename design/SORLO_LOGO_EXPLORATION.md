# Sorlo logo exploration

**Date:** 1 November 2026. **Status:** Soft Tips selected for the current app prototype. The user prefers the name **Sorlo** and rejected the earlier S-shaped route icon. Name and trademark clearance remains open; see [NAME_AND_LOGO_EXPLORATION.md](NAME_AND_LOGO_EXPLORATION.md).

## Generated studies

The images were made with the built-in image generator from text prompts. They are raster concept boards, not final logo files.

| Board | Purpose | Review |
| --- | --- | --- |
| [Six directions](concepts/sorlo-logo-six-directions.png) | Portal, Planes, Waypoint, Tabs, Ribbon, Threshold | The second **Planes** direction received positive user feedback. The Waypoint mark reads as navigation but is generic; Ribbon revisits the rejected S motif. |
| [Three quieter directions](concepts/sorlo-logo-three-directions.png) | Open Corner, Nested Planes, Quiet Gateway, with light/dark icon previews | Nested Planes is a softer alternative to the angular Planes mark. The gateway can read as a generic home/door icon. |
| [Bright blue palettes](concepts/sorlo-logo-blue-palettes.png) | Four blue-dominant palette variants of the original angular Planes mark, with pale and charcoal icon previews | This responds to the user's clarification that the file explorer itself is designed to use mostly blue. The wordmark is dark charcoal; the symbol uses two blue tones. The small amber accent in the fourth option is optional. |
| [Cobalt and sky refinements](concepts/sorlo-logo-blue-refinements.png) | Three shape refinements of the top-left blue palette | The user said the first cobalt/sky option was “ok.” A softens the tips, B reads more like file planes, and C compacts the original. The generated differences between A and C are small; B is the clearest distinct next direction. |

The initial bright multicolor trial was rejected as ugly and is not retained as a project concept. The user's clarification was that the **app is intentionally mostly blue**; color work should fit that design rather than move the identity away from blue.

## Current direction

Use **A Soft Tips** in the cobalt and sky blue palette. The user explicitly selected it on 1 November 2026. The source concept was isolated with the built-in image generator as [a transparent reference](concepts/sorlo-soft-tips-isolated-reference.png), then redrawn deterministically as [a clean vector](../app/assets/sorlo-mark.svg). The app icon adds a charcoal tile in [the app-icon vector](../app/assets/sorlo-app-icon.svg). PNG and Windows ICO assets are rasterized from these vectors. The prototype sidebar, browser title, favicon, Windows window icon, and macOS Dock icon use this direction. The generated cutout has minor edge artifacts and is not used by the app. A [Windows Electron screenshot](concepts/sorlo-app-brand-preview.png) records the implementation in the current prototype. macOS display has not been checked.

Do not infer small-size legibility from the generated inset previews. Rebuild the chosen mark as a clean vector, then test actual 16/32/64 px raster exports on the app's real light and dark surfaces and in high-contrast mode. Check color contrast, grayscale shape, and whether the symbol remains distinguishable from existing file-manager icons. Generated lettering and geometry also need deterministic redrawing before release.

## Prompt record

**Mode:** built-in image generation. **Final retained palette prompt:** use only the top-middle “Planes” symbol from the six-concept reference board; preserve two offset interlocking angular planes and a white central notch; make four blue-dominant options (cobalt/sky, azure/ultramarine, cornflower/periwinkle, royal blue with a small amber accent); use a dark charcoal `Sorlo` wordmark; show pale and charcoal app-icon previews; use flat solid colors without gradients, glow, or 3D. The first two retained boards were prompted as six distinct Sorlo directions and then three quieter symbol directions with small icon previews.

**Refinement prompt:** use only the top-left cobalt/sky palette; preserve the two-plane composition and white central notch; show three shape variations named Soft Tips, File Planes, and Compact with the same colors, charcoal wordmark, and pale/dark icon previews; avoid a lightning or paper-airplane look.
