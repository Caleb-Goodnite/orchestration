# Frontend anti-slop rules

Rules for building frontends that don't read as generic AI output ("AI slop").
Read this before writing any UI code in this project.

Sources:
- [frontend-design SKILL.md, anthropics/skills](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md)
- [Prompting for frontend aesthetics, Claude Cookbook](https://platform.claude.com/cookbook/coding-prompting-for-frontend-aesthetics)

## Why this exists

Models drift toward the most common patterns in their training data. Left
alone, that produces the same palette, the same fonts, and the same card grid
for every brief. The fix is to make deliberate choices that fit this specific
product, then check the result against the defaults listed below.

## Process

1. Before coding, name the product, its audience, and its primary job in one
   or two sentences. Pull visual choices from that subject, not from habit.
2. Write a short design plan: 4-6 named hex colors, the typefaces and their
   roles, a layout concept, and one sentence on what makes the page distinct.
3. Review the plan against the brief. If any part could be the default for any
   similar page, revise it and note what changed and why.
4. Build the plan. Keep the design tokens (colors, fonts, spacing, radii) as
   CSS variables in one place.
5. Critique the finished page: remove one decorative element, then check it
   again on a phone-width screen.

## Typography

- Avoid default families: Inter, Roboto, Arial, Open Sans, Lato, and the
  system UI stack. Choose a font that suits the subject.
- Use one family, or two that are clearly distinct (for example a display
  serif with a geometric sans, or a sans with a monospace for data). Don't
  pair two similar sans-serifs.
- Make contrast strong: weights like 200 vs 800, sizes that jump 3x rather
  than 1.5x.
- Treat the headline as part of the design, not a neutral label.
- Avoid these tells: accenting one word in a headline (italic, bold, or a
  different color), ALL-CAPS tracked labels above headings, and small
  decorative labels above content with no job to do.
- Keep body lines under about 80 characters. Give serif body text slightly
  more line-height than sans-serif.

## Color and theme

- Commit to one cohesive palette. Dominant colors with one or two sharp
  accents look more deliberate than evenly spread colors.
- Pick a palette because it fits the subject, not because it is common.
- Avoid the common AI defaults:
  - purple or indigo gradients, especially on white
  - a cream background with a terracotta or clay accent
  - a near-black background with a single acid-green or vermilion accent
  - tinted near-black (#0B0B0B, #111) used as "black"
  - gradient washes used as decoration
- Define every color as a CSS variable.

## Layout and structure

- Don't default to a hero with a big number, a small label, and a gradient
  accent. Use it only if it is the best option for this brief.
- Avoid the SaaS-card kit: identical rounded cards, one radius for everything,
  the same soft grey shadow on each card, and a three-column feature grid
  with icons.
- Avoid centered-everything layouts. Choose alignment (left, center, or
  justified) on purpose.
- Structural elements (borders, dividers, numbers, steps) should encode
  information. Use numbered markers only when the content is a real sequence.
- Use a hairline rule, a radius, or a shadow only where it helps the hierarchy.
- Spend boldness in one place. Let one element be the memorable thing and keep
  everything around it quiet.

## Motion

- Use a single orchestrated moment, such as one page-load sequence with
  staggered `animation-delay`, rather than scattered effects.
- Don't put fade-and-slide-up on every section or hover transitions on every
  card. That is the generic default.
- Motion should answer a user action (opening, expanding, confirming) and show
  what changed.
- Prefer CSS for motion. Respect `prefers-reduced-motion`.

## Backgrounds and atmosphere

- Avoid flat solid backgrounds when a subtle layered treatment fits the
  subject: layered gradients, a geometric pattern, or a faint texture.
- Keep it subtle enough not to hurt text contrast.

## Copy

- Write for the end user in plain words. Name things by what they do, not by
  how the system is built.
- Use active, specific labels. "Save changes", not "Submit". A button and the
  message it triggers should use the same word.
- Errors say what happened and how to fix it. Empty states invite action.
- Use sentence case and a conversational tone. Don't use filler copy such as
  "Unlock the power of...".
- Remove any words that don't help the user navigate.

## Quality floor (always required)

- Responsive down to a phone-width screen.
- Visible keyboard focus on every interactive element.
- `prefers-reduced-motion` respected.
- Text and interactive controls meet WCAG AA contrast.
- Harmonious colors; no clashing accents.
- Selectors don't cancel each other out (watch padding and margin on
  section-level classes combined with element selectors).

## Pre-ship checklist

- [ ] Product, audience, and primary job named before coding
- [ ] Font is not Inter, Roboto, Arial, Open Sans, Lato, or the system stack
- [ ] No purple/indigo gradient, cream+terracotta, or black+neon-accent scheme
- [ ] No identical rounded-card grid with shadows and gradient washes
- [ ] No ALL-CAPS eyebrow labels or one-word headline accents
- [ ] No numbered markers unless the content is a sequence
- [ ] Only one orchestrated motion moment; no per-card hover on everything
- [ ] Colors and fonts are CSS variables
- [ ] Copy uses active, specific verbs
- [ ] Checked at phone width; focus states and reduced motion work
