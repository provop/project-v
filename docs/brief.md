# Film programme

Approved 2026-12-26. The owner requested a cinematic Lenis introduction from the first frame into the real product, adapting useful MotionSites prompts and replacing all inherited visuals. Use a full-bleed landscape, curved print sequence, interactive version study, warm paper library, new editor, navigation and tour. Bold, cinematic, tactile. Pair DM Sans with IBM Plex Mono, ivory, ink and vermilion. Keep the local model, all four media types, offline use and existing exports. Local preview only. See [motion studies](component-recipes.md).

# The Living Archive

Approved 2026-12-26. Replace the sculpture and fragmented controls with a continuous visual identity across the entry, workspace, tour and editor. Keep the existing storage, content and workflow. Lusion inspired the framing, Cosmos the search hierarchy and Raindrop the organization. The live Lusion loader and mobile shell were visible, its full animation was not verified. See design.md for implementation choices. Local preview only.

# Phase 2 approved direction

Approved by the owner on 2026-12-25 in response to the Phase 2 direction question.

## Product intent

Project V is a local-first creative workspace. Its interface prioritizes making, finding and reusing actual ideas. All current data and workflows remain available.

## Baseline findings

- At 320 px, the large latest-item feature pushes creation, filtering and the first library row far down the page. The populated desktop library also devotes most of its width to the latest item.
- The large opening appears again when returning to a saved workspace. Its scroll integration outlives the opening when removed.
- The editor uses an oversized title, broad empty canvas and a high-contrast dark inspector. Short documents need a better balance between writing room and reachable details.
- Baseline captures are in `.cache/phase2-baseline/`, generated from fictional content at six viewport widths.

## References inspected

- [Are.na](https://www.are.na/) — public homepage and product illustrations demonstrate restrained content-first collection and search hierarchy.
- [Eagle](https://en.eagle.cool/) — public homepage and product illustration demonstrate a useful compact library and dedicated metadata inspector.
- [Milanote](https://milanote.com/) — public site reached through Camofox. Supports the general principle of grouping real creative content into meaningful collections.
- [Awwwards](https://www.awwwards.com/) — gallery inspected for typography and visual craft. No template or asset imported.
- [Kosmik](https://www.kosmik.app/) — reached, but access to its product is restricted following service closure. Excluded as a product-interface reference.

Camofox returned successful desktop navigation and screenshots for Are.na, Eagle, Awwwards and Kosmik. Mobile viewport requests timed out; the actual Project V responsive layouts were captured in Chrome at all target widths. Product websites were public references only, without account access or private product sessions.

## Approved design

**Precise, editorial, expressive.** Warm paper (`#f7f5ef`), light rail (`#eeece5`), white writing surface (`#fffefa`), ink (`#202329`), cobalt primary (`#2944d4`). Use locally bundled Archivo for interface and headings, and Literata for written content. Retain the original sculpture as opening and empty-library imagery.

Design the populated library around creation controls and real items, with a secondary latest-item preview on desktop. On narrow screens place the preview after the library. Let the preview open the same focused editor used by rows and gallery cards. Use modest borders and consistent spacing, with clear selection and focus. Keep editing controls and save status visible, and use the inspector for tags, project, collections and history. Returning visits go straight to saved work.

Preserve the existing React/Vite/IndexedDB stack and offline experience. Use existing CSS, GSAP and Lenis where appropriate. Changes are local until an authorized deployment decision. See [phase.md](../phase.md) for the milestones and acceptance checks.
