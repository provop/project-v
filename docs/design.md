---
name: Project V
description: "A private creative library with a cinematic introduction and a paper-toned studio."
colors:
  red: "#b63312"
  red-hover: "#90280f"
  flare: "#fc5526"
  prompt: "#964128"
  prompt-green: "#2d4742"
  prompt-charcoal: "#484039"
  note: "#e9dfc2"
  paper: "#f7f5ef"
  ink: "#201e1b"
  muted: "#6b655d"
  line: "#d6d1c7"
  ash: "#eae6dc"
  night: "#181714"
  ivory: "#fffaf1"
  white: "#fff"
  field: "#fffefa"
  search: "#34322c"
typography:
  display:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "min(16.4vw, 28svh)"
    fontWeight: 560
    lineHeight: 1.1
    letterSpacing: "-.023em"
  headline:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "3.6rem"
    fontWeight: 560
    lineHeight: 1.06
    letterSpacing: "-.021em"
  title:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "1.14rem"
    fontWeight: 610
    lineHeight: 1.2
    letterSpacing: "-.023em"
  body:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "1rem"
    fontWeight: 440
    lineHeight: 1.5
  label:
    fontFamily: "IBM Plex Mono, monospace"
    fontSize: ".74rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: ".055em"
rounded:
  tag: "4px"
  print: "5px"
  thumbnail: "6px"
  control: "8px"
  cover: "10px"
  overlay: "14px"
  entry: "50px"
spacing:
  cluster: "6px"
  icon: "8px"
  inset: "12px"
  row: "16px"
  column: "24px"
  gallery-row: "36px"
  edge: "clamp(20px, 4.3vw, 100px)"
components:
  button-entry:
    backgroundColor: "{colors.ivory}"
    textColor: "{colors.night}"
    rounded: "{rounded.entry}"
    padding: "0 19px 0 23px"
  button-primary:
    backgroundColor: "{colors.red}"
    textColor: "{colors.white}"
    rounded: "{rounded.control}"
    padding: "0 18px"
  button-primary-hover:
    backgroundColor: "{colors.red-hover}"
  button-secondary:
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 14px"
  button-quiet:
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 14px"
  button-danger:
    textColor: "#a22915"
    rounded: "{rounded.control}"
    padding: "0 14px"
  field:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "10px 12px"
  search:
    backgroundColor: "{colors.search}"
    textColor: "{colors.white}"
    rounded: "{rounded.control}"
    padding: "0 12px"
  directory-current:
    backgroundColor: "{colors.ash}"
    textColor: "{colors.red}"
    rounded: "{rounded.control}"
    padding: "0 12px"
  tag:
    backgroundColor: "{colors.ash}"
    textColor: "#564b40"
    rounded: "{rounded.tag}"
    padding: "5px 8px"
  prompt-cover:
    backgroundColor: "{colors.prompt}"
    textColor: "#fff6e9"
    rounded: "{rounded.cover}"
    padding: "{spacing.column}"
---

# Design System: Project V

## Overview

**Creative North Star: "Film festival programme"**

A single photograph introduces the library. As the frame pulls back, the same ridge becomes a print you can browse and a reference for three versions of a prompt.

The studio keeps the dark masthead and opens up the paper below it. Covers carry the strongest colors. Titles, tags and dates sit directly on the page so the eye can scan across a row.

**Key Characteristics:**

- One photograph connects the opening, print shelf and prompt example.
- Warm paper holds the work. Dark surfaces frame navigation and search.
- Closely spaced headings pair with small monospaced counters.

## Colors

### Primary

Use brick red for the main studio action, current view, selection and keyboard focus on paper. Darken filled actions on hover. The brighter orange flare belongs to the studio mark.

### Secondary

Prompt covers cycle through clay, pine and charcoal by position. Notes use straw with dark lettering. These colors distinguish covers without assigning a status to a prompt.

### Neutral

Use ink for titles, muted brown for metadata, ash for tags and active controls, and fine warm lines between tool groups. Fields sit just above paper in brightness. Ivory lettering crosses the dark landscape. The search field stays lighter than the night masthead.

**The Selection Rule.** Pair color with a visible cue. Underline the current chapter, fill the current directory button and check selected records.

## Typography

Use locally bundled DM Sans for the title, controls and writing. The display fits one line against the sky. The library headline steps down to 2.15rem on phones. Record titles use a heavier weight than the excerpts above them. The editor gives prose more room (1.2rem with 1.65 line height on desktop).

**The Counter Rule.** Use IBM Plex Mono for chapter numbers, counts, dates, shortcuts and compact status labels. Keep navigation and actions in DM Sans.

## Layout

Align the masthead, directory, controls and library to the same fluid edge. Center search between the wordmark and utilities. Gallery columns start at 268px with wider gaps between rows than between columns. Switch to three columns at 1180px, two at 940px and one at 530px.

At 940px the directory becomes a drawer. At 720px search takes its own row and the details panel moves below the document. Keep the editor toolbar sticky and center the document within 1024px. On the introduction, stack the workflow at 820px and keep the entry action visible when chapter links disappear at 680px.

## Elevation & Depth

The selected print faces forward. Each step away tilts, shrinks and dims its neighbors. Soft shadows separate overlapping prints, the angled prompt proof and the floating tour from their backgrounds.

**The Flat Library Rule.** Keep saved records flat on paper. Separate rows with fine lines and gallery items with space. Show selection with an inset outline on the cover.

## Shapes

Use a pill for workspace entry and circles for chapter and print arrows. Studio controls have modest corners and a minimum height of 44px. Give gallery covers softer corners than list thumbnails. Tags have the smallest corners and no button border.

## Components

- **Entry and shelf.** Lenis and GSAP tie the opening crop to scrolling. Center one of five 4:5 prints by tapping, dragging, using the arrow keys or pressing a circular arrow. With reduced motion, stack the scenes in normal flow and keep direct controls available.
- **Actions.** Fill the leading create or save action. Outline adjacent creation tools and leave quiet actions unfilled. Use warm hover fills, a small press response and reduced opacity for disabled buttons.
- **Fields and navigation.** Show a visible focus outline on paper and a light outline on dark tools. Keep the search shortcut visible until typing begins. Use a thin underline for the active introduction link.
- **Records.** Crop media to the cover. Text covers show an icon above up to four lines. Place the format and project above the title, then up to three tags beside the date. Switch to compact thumbnails and an excerpt in list view.
- **Editor and tour.** Leave writing fields borderless at rest. Group details on a slightly darker panel. Anchor the tour to the lower right and outline its target.

## Do's and Don'ts

### Do:

- **Do** keep the selected print face-on and its position visible.
- **Do** preserve direct workspace entry and keyboard access when motion is reduced.

### Don't:

- **Don't** put introductory artwork into saved records.
- **Don't** apply smooth scrolling to the studio or add shadows to gallery records.
