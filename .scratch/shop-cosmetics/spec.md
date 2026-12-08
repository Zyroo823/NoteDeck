# Shop cosmetics · Midnight Grid

The server uses the shared catalog to set prices, validate purchases and choose equipment slots. Stable IDs identify ownership. Renderer keys select artwork independently of those IDs. The existing items belong to Originals. Missing or misplaced equipped IDs resolve to Ink, the default cover, or the default portrait surround when read.

| Item | Slot | ID | Study Points | Design decision |
| --- | --- | --- | ---: | --- |
| Crossline | Cover | midnight-crossline | 90 | Keep the left 44% calm. Draw a single indigo band across a field of slate registration dots on the right. |
| Orbitals | Frame | midnight-orbitals | 100 | Draw two concentric circles in a 40-unit view box. A navy channel separates the strokes at 28, 40 and 96px. |
| Graph | Avatar | midnight-graph | 40 | Interrupt a thin ruled grid behind the learner’s initial. The grid, clear field and glyph scale together. |

UI/UX Pro Max informed Crossline’s quiet text area, Orbitals’ small-size separation and Graph’s monogram contrast. The collection uses navy #10192A, slate #455471 and indigo #A9B4FF. Indigo text on the navy field has an 8.92:1 contrast ratio. All three designs are static.

## Asset provenance

The three geometries are original NoteDeck source artwork in ProfileArtwork.tsx, ProfileAvatar.tsx and reward-shop.css. They use SVG primitives, CSS and the app’s inherited font. No third-party art licenses or attribution requirements were introduced. Existing Lucide motifs retain the license supplied in node_modules/lucide-react/LICENSE.

## Review

The review directory contains the actual renderers on light and dark surfaces at 28, 40 and 96px and covers at 360px and 1280px. The name overlaid in the cover captures tests the safe area. The live profile keeps its name below the artwork.

## Studio, Terminal, Contour and Glasshouse

All twelve items use original, static NoteDeck SVG geometry and CSS in src/components/collectionArt.tsx and src/components/reward-shop.css. The monograms use the app font or the local monospace font. The items introduce no external assets. UI/UX Pro Max informed the item-specific decisions below.

| Collection | Cover decision | Frame decision | Avatar decision |
| --- | --- | --- | --- |
| Studio | Cutout (150) keeps the disk, block and quarter-circle to the right of the text field. | Offset (90) uses two displaced hard-edged rings with an asymmetric silhouette. | Block (45) puts the vermilion rectangle low on the left to clear the initial. |
| Terminal | Listing (100) limits emphasis to one green line of code. | Brackets (45) leaves the middle of each side open at small sizes. | Caret (90) moves the mono initial left to make room for a static cursor. |
| Contour | Watershed (175) repeats one irregular ridge around an off-center summit. | Intervals (150) uses three unequal strokes and generous gaps. | Basin (175) puts the contours low and clears the strokes around the initial. |
| Glasshouse | Headland (45) layers two flat arcs to the right of the portrait. | Aperture (110) cuts a single clean opening in a dark teal band. | Pane (100) uses one shallow color boundary behind a dark initial. |

Cover safe-area text contrast is 12.31:1 for Studio, 7.53:1 for Terminal, 9.21:1 for Contour and 8.38:1 for Glasshouse in both themes. The six collections-* sheets in review/ show each combination in both themes, each portrait at 28, 40 and 96px, and each cover at 360 and 1280px. Sample overlay names are review annotations.

## Browsing and trying on

The category and collection controls filter the same catalog. All includes Originals and the five themed collections. Tiles sort by equipped, owned, affordable, then the remaining items. Within each group the lower price appears first. The grid uses two, three, or four columns according to the width available inside the shop.

Selecting a tile temporarily applies that item to the learner’s own profile artwork. Back to shop or Escape returns focus to the tile. Buying uses the wallet confirmation dialog. Equipping an owned item is a separate action.

## Task 4 verification

The audit sheets in review/ cover all 26 catalog items at 28, 40 and 96px in light and dark, plus the eight full covers at widths of 360 and 1280px. The sample name is an overlay used only for these checks. Contrast was measured against pixels in the 76 × 24px sample area at (24, 10). Minimum contrast across the new covers was 7.53:1. The historical Ridgeline cover reached 3.42:1 with the dark sample label at this placement. The live profile renders its name below the artwork.

At 28px the gap in Aperture is subtle on dark surfaces. Sea Glass with the translucent Ink avatar reads as a segmented disk in dark mode. Legacy artwork retains its original styling. Six full-profile combinations covering all original avatars, covers and frames matched a reconstruction of the earlier profile markup in both themes in Chromium. Reduced-motion captures had zero active animations.

The catalog and signed-in route tests cover all renderer references, valid categories and prices, unique IDs and names, historical purchases, missing equipped IDs, unknown selections, insufficient points, repeated purchases and competing writes. The three included avatars retain their zero prices. Purchase and equip accept an item ID and derive its category on the server. Supplying a conflicting category is rejected as an extra request field.
