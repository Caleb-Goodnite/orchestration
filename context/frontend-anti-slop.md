# Frontend anti-slop rules

Rules for building frontends that don't read as generic AI output ("AI slop").
Read this before writing or changing any UI code in this project. The
hard bans are the fastest check; the sections below explain how to make
choices instead.

Sources:
- [Signs of AI slop in design: 21 patterns, Paralect](https://www.paralect.com/blog/signs-of-ai-slop-in-design)
- [Spot the Slop: A UI Designer's Guide to Fixing AI Defaults, Mania Design](https://www.mania.design/blog/spot-the-slop-a-ui-designers-guide-to-fixing-ai-defaults/)
- [Impeccable slop detector catalog](https://impeccable.style/slop/)
- [no-slop-ui banned patterns and review checklist, LeoStehlik](https://github.com/LeoStehlik/no-slop-ui)
- [How to Make Your UI Look Less Like AI Slop, Tremoloo](https://www.tremoloo.com/blog/how-to-make-ui-look-less-like-ai-slop)
- [frontend-design SKILL.md, anthropics/skills](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md)
- [Prompting for frontend aesthetics, Claude Cookbook](https://platform.claude.com/cookbook/coding-prompting-for-frontend-aesthetics)

## Why this exists

Models drift toward the average of their training data. Left alone, that
gives the same font, palette, gradient, and card grid for every brief. The
output is clean and competent, but nobody made a decision. The fix is to make
a deliberate choice for this product and then remove the defaults.

## Process

1. Set the direction before any code. Write five lines:
   - Product: what it does and for whom, in one plain sentence.
   - Character: two or three concrete words. Ban "clean", "modern", "sleek",
     and "premium"; they describe every template.
   - World: the material the product belongs to. It sets the neutrals and the
     accent.
   - Moments: the one or two places that get rich color or detail.
   - Signature: one small detail only this product would have.
   If you could swap in a competitor's name and the page would still fit, the
   direction isn't done.
2. Write a short plan: 4-6 named hex colors, the typefaces and their roles, a
   layout sketch, and one sentence on what makes the page distinct.
3. Check the plan against the hard bans below. Revise any part that could be
   the default for any similar page.
4. Build it. Put colors, fonts, spacing, and radii in CSS variables in one place.
5. Audit the result before calling it done. Go through it and list every
   tell with where it lives, then fix them in this order: spacing, color,
   copy, type, layout, visuals, motion. Finish each pass across the whole page
   before starting the next.
6. Look at it on a phone-width screen. Remove one decorative element and check
   again.

## Hard bans (check these first)

These show up in most AI output. If any of them is present, revise the page.

- Purple, indigo, or blue-to-purple gradients on backgrounds, buttons, or
  headlines
- Gradient text
- Glassmorphism or frosted panels on content
- Glows, neon edges, colored shadows, and radial color washes or spotlights
- Background grid lines or dot grids on pages that aren't maps or canvases
- Emoji as icons, anywhere (buttons, headings, list items, labels)
- Sparkle, "New", "Beta", or "AI" badges on features that aren't new
- Pulsing or "LIVE" status dots when nothing is live
- A colored stripe on one side of a rounded card (keep it for real warnings)
- Eyebrow labels: a small all-caps word above every heading
- Accenting one word in a headline with italic, bold, or a color
- All-caps body text, or tracked all-caps labels
- Monospace for labels, buttons, and inputs (keep it for code and numeric
  table columns)
- Inter, Roboto, Arial, Open Sans, Lato, or the system UI stack as the only font
- Greetings with waving hands or "Welcome back, Sarah!" headlines
- Exclamation marks in UI copy
- Numbers written as words ("three" instead of "3")
- Identical rounded cards, one radius for everything, one soft shadow for everything
- Cards inside cards
- Initials in colored circles, grey logo boxes, or empty image-icon frames
  standing in for avatars, logos, or photos
- Fake testimonials, round-number stats, or unnamed "customers" as social proof
- Bounce or elastic easing; marquees; blinking cursors

## Typography

- Make a font decision. Pick one display face with personality and one body
  face, or one family used with clear contrast. Don't use a default family.
- Keep to two weights (400 and 500) with hierarchy from size and color.
  Use larger jumps in size rather than heavier weights.
- Keep body lines under about 80 characters. Give serif body text slightly more
  line-height than sans-serif.
- Use `tabular-nums` for figures in tables and stats, and one number format
  across the whole screen.
- Don't use tight leading or justified text.

## Color

- Commit to one palette tied to the world of the product. Use one tinted
  neutral ramp, three text roles, and one accent used sparingly on the primary
  action or the number that matters.
- Use color for meaning, not decoration. A color should always mean the same
  thing across the product: primary action, warning, success, or error.
- Name color tokens by what they do (`--action`, `--danger`), not by how they
  look (`--gradient-start`).
- Avoid the common AI palettes: cream with a terracotta accent, near-black with
  a neon accent, and tinted near-black (#0B0B0B, #111) used as "black".
- Borders are hairlines at a low opacity of the text color. Avoid gradient borders.
- Check text contrast. Body text needs at least 4.5:1 against its background.
  Light grey is fine only for things a person can skip.

## Layout and structure

- Lead with the product, not a marketing hero. For an internal tool, the first
  screen is the working surface with a standard page header (h1 and one line).
- Use one hero idea for a landing page: headline, one line of support, one
  button, and a real picture of the product. Skip the big-number-plus-gradient
  stat block unless it is the best option for this brief.
- Don't overstuff screens. For each element, ask what the user does with it. If
  the answer is nothing, remove it. Dashboards answer the one or two questions
  people open them for.
- Show information when it's needed. Use progressive disclosure: put secondary
  controls behind a click, not all visible at once.
- Make hierarchy with intentional variation. The primary thing is bigger,
  closer, or heavier. Secondary things recede.
- Use spacing to group. Space inside a group should be smaller than space
  between groups. Use a 4px grid and give equal things equal sizes; no one-off
  values like `mt-[13px]`.
- Don't use numbered markers (01, 02, 03) unless the content really is a
  sequence.
- Don't center everything by default. Pick left, center, or justified on purpose.
- Use a dense, scannable layout for dashboards and tables. Avoid oversized
  padding for its own sake.

## Components and borders

- Give different things different shapes. Buttons, cards, and inputs don't
  need the same radius. Keep controls at 6-10px. Nested radii add up: inner
  radius equals outer radius minus padding.
- Use borders only where a block needs to stand apart: a selected item, a form,
  or a table row. Don't box every section and every item inside it.
- Most elements don't need a shadow. If you use one, keep it subtle, for
  example `0 2px 8px rgba(0,0,0,0.08)`.
- Use solid buttons or outlined buttons. No gradient fills, no pills everywhere.
- Use a plain underline or border for tabs. Use a plain input label above the
  field, not a floating label.
- Use simple, quiet dropdowns and modals. No slide, scale, or spring entrances.
- Use one icon set at one size and stroke width, or skip icons and use text.

## Imagery and proof

- Use at least one real image on each important page: a screenshot of the
  product or a photo of the team. Don't leave placeholders in place.
- Show the real thing instead of a drawing with labels. If you can't show it,
  write one clear sentence and skip the illustration.
- Show the product doing one real task in the demo section, using a screenshot
  or short recording with a caption. Don't use paragraphs in place of a demo.
- Use real names, roles, and sources for proof. If you have no real proof yet,
  leave the section out.
- Keep backgrounds solid or a single subject-driven texture. Don't use
  decorative gradient washes.

## Motion

- Use motion only to show a state change: opening, expanding, confirming,
  or a hover color change.
- Don't put a fade-and-slide on every section or every card. Content should
  appear immediately. If you use one entrance, animate one element, keep it
  under 300ms, and make sure the content is readable with no script running.
- Don't loop anything for decoration.
- Respect `prefers-reduced-motion`.
- Prefer CSS. Hover changes should be color, border, or shadow only, not
  transform or scale.

## Copy

- Write for the person using the product. Name things by what they do, in
  plain words. Don't name them by how the system is built.
- Use short headings that start with a verb, and make them specific to one
  kind of user. Put feature lists below the headline, not in it.
- Use active labels. "Save changes", not "Submit". A button and the message it
  triggers use the same word.
- Use sentence case. Skip the exclamation marks.
- Use digits for numbers.
- Don't use filler or hype: "unlock", "seamless", "supercharge", "clarity",
  "command center", "all-in-one", "build the future". Don't use em dashes as
  a habit. Don't use "not X, but Y" constructions for effect.
- Errors say what happened and how to fix it. Empty states say what to do next.
- Remove any word that doesn't help the user find their way.

## States

Designers and reviewers look for these, and models usually skip them. Build
all of them:

- Empty: say what goes here and give the next action.
- Loading: keep the layout's dimensions stable.
- Error: say what went wrong in plain language and how to fix it.
- Disabled, active, selected, and focus states on every interactive element.
- Long labels and empty data don't break the layout.

## Quality floor (always required)

- Responsive down to a phone-width screen, with no overlapping text or controls.
- Visible keyboard focus on every interactive element.
- `prefers-reduced-motion` respected.
- Text and controls meet WCAG AA contrast.
- Selectors don't cancel each other out. Watch padding and margin on
  section-level classes combined with element selectors.

## Review checklist

Mark each item PASS or FAIL. If two or more sections fail, or any hard ban
appears, revise before calling it done.

- [ ] Direction written in five lines, and the product fits no competitor's name
- [ ] No hard bans from the list above
- [ ] Font is a deliberate choice, not a default family
- [ ] Colors are CSS variables, named by role, and each color has one meaning
- [ ] Hierarchy has intentional variation; nothing is uniform
- [ ] No overstuffed sections; every element has a user action
- [ ] Empty, loading, and error states exist and are written in plain language
- [ ] Real images or real product shots; no placeholders or fake proof
- [ ] Motion is limited, has a purpose, and respects reduced motion
- [ ] Copy is specific, active, sentence case, with digits for numbers
- [ ] Checked at phone width; focus states and contrast pass
