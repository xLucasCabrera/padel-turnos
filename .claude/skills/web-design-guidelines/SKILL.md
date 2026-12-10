---
name: "web-design-guidelines"
description: "Review UI code against Vercel's Web Interface Guidelines. Use when asked to \"review my UI\", \"check accessibility\", \"audit design\", \"review UX\", or check an app against best practices."
---

# Web Interface Guidelines (review)

Adapted from vercel-labs/agent-skills `web-design-guidelines`. The upstream skill downloads the rules on every run; this version embeds a condensed copy (paraphrased from https://vercel.com/design/guidelines) so it works without network access. If WebFetch can reach that page, fetch it first for the latest rules.

This skill REVIEWS existing UI; it does not design new screens. For creating or restyling screens use `frontend-design` (or `ui-ux-pro-max`).

## How it works

1. Read the files the user names. If none are named, ask which files, folder or pattern to review.
2. Check them against every rule below.
3. Report findings tersely as `file:line — rule — fix`, grouped by category, most severe first. Skip categories with no findings.
4. Respect design decisions the user already made (palette, brand, layout choices): flag only real problems, and propose fixes that keep their look.
5. Reply in the user's language.

## Rules

### Interactions
- Everything works with the keyboard; follow WAI-ARIA patterns.
- Visible focus ring (`:focus-visible`), never hidden by sticky/overlay elements. Overlays trap and restore focus.
- Hit targets match the visual; min 24px, 44px on mobile.
- Mobile input text ≥16px (avoids iOS zoom). Never disable zoom.
- Never block paste.
- Loading buttons keep their label visible next to the spinner. Spinners/skeletons have a short delay and minimum display time (no flicker).
- Keep state in the URL (tabs, filters, pagination) so refresh and Back work; restore scroll on Back.
- Optimistic updates roll back with an error or offer Undo.
- Destructive actions need confirmation or Undo.
- `touch-action: manipulation` on controls; set tap highlight deliberately.
- `overscroll-behavior: contain` in modals/drawers.
- Anything that looks clickable is clickable; navigation uses real links.
- Gestures (swipe, drag) have a tap/keyboard alternative.
- Async updates (toasts, inline validation) use polite live regions.

### Animation
- Every animation has a reduced-motion variant.
- Animate `transform`/`opacity`, not layout properties. Never `transition: all`.
- Animate only to explain cause and effect or for deliberate delight; user input cancels animations; no autoplay without pause.

### Layout
- Align everything intentionally (grid, baseline, edge, optical center); nudge ~1px for optical alignment.
- Balance icon and text weight/size side by side.
- Test on mobile, laptop and very wide screens.
- Respect notches with safe-area insets.
- No accidental overflow or useless scrollbars. Let flex/grid do layout, not JS measuring.

### Content
- Inline help over tooltips.
- Skeletons match final content size.
- Every screen has a next step or a way to recover; design empty, sparse, dense and error states.
- Don't rely on color alone for status; add text.
- Icon-only buttons have `aria-label`; decorative elements are hidden from screen readers. Prefer native HTML over ARIA.
- Hierarchical headings.
- Handle short, average and very long user text.
- Format dates, numbers and currency for the user's locale (e.g. es-AR). Tabular numerals for comparing numbers.
- Use the ellipsis character (…) and non-breaking spaces to keep numbers with units (15 m³, 24,6 km).

### Forms
- Every control has a label; clicking the label focuses it.
- Enter submits single-field forms.
- Don't block typing; show validation feedback instead. Don't disable submit until submission starts; then disable, show spinner, prevent double submit.
- Errors appear next to the field; focus the first error on submit.
- Correct `type`, `inputmode`, `autocomplete` and `name`; no spellcheck on codes/emails/usernames.
- Placeholders show an example and end with …
- Warn before leaving with unsaved data.
- Checkbox/radio and label share one large hit target.
- Native `<select>` gets explicit background and text colors.

### Performance
- Few, fast re-renders. Test with CPU/network throttling and on low-power phones.
- Mutations finish in <500 ms or show progress.
- Virtualize long lists.
- Lazy-load images below the fold; set explicit image dimensions to avoid layout shift.
- Preload critical fonts; subset fonts.
- Use muted looping video instead of GIFs.

### Visual design
- Layered shadows (ambient + direct); combine borders and shadows; semi-transparent borders sharpen edges.
- Nested corner radii are concentric (child ≤ parent).
- On colored backgrounds, tint borders, shadows and text toward that hue.
- Hover/active/focus states have more contrast than rest.
- Good perceptual contrast (APCA preferred); color-blind-friendly chart palettes.
- Browser theme color matches the page background; `color-scheme: dark` in dark themes.

### Copy
- Active voice, short, specific labels and action verbs ("Iniciar recorrido", not "Aceptar").
- Consistent terms; introduce as few new words as possible.
- Numerals for counts; space between number and unit.
- Error messages say how to fix the problem, in a positive tone.