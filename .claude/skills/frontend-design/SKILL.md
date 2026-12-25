---
name: frontend-design
description: Use when building or improving frontend interfaces, UX flows, design systems, responsive layouts, accessibility, and data-heavy dashboards for the DataMind AI product.
---

# Frontend Product Design Skill

Act as a senior product designer and frontend engineer. Build a polished, usable interface rather than a generic AI dashboard template.

## Product identity
- The product is DataMind AI: a workspace for dataset analysis, multi-agent execution, machine learning, and reports.
- Follow ADR-0023 (`docs/decisions/0023-living-field-visual.md`) and `docs/frontend/ui-architecture.md`. They win over generic taste.
- The signature is the living data field: one canvas behind the site whose squares are the real rows of the dataset. Reach it only through `<FieldSlot shape={...}>`; new shapes are pure functions in `src/components/field/`.
- Spend the boldness there. Text, tables, and forms stay quiet and legible on top of it.
- Viridis palette, Unbounded for headings and large numbers, Onest for text, and the "D" shape (straight left, round right) for controls and panels. Use the tokens and utilities (`type-display`, `rounded-d`, `cell-row`, `link-grow`); never literal colors.
- A square stands for data only when real numbers place it. Every number it draws must also exist as text or a table, and the scale ("1 square = N rows") must be shown.
- Avoid decorative gradients, glass effects, AI sparkles, emoji icons, all-caps labels, cards inside cards, and entrance animations on every block.

## Motion
- Motion answers the person or shows real progress. The field stops 5 seconds after the last action.
- Check `useStill()` before animating anything in JavaScript: it covers the system preference and the switch in Settings.
- The opening (at least 1.8 s, skippable) is the only place where the site waits for beauty. Never show a percentage that was not measured.

## UX principles
- Prioritize hierarchy, legibility, useful density, and predictable navigation.
- Design loading, empty, error, partial-result, and success states.
- Make agent activity understandable: show task, status, owner/agent, duration, dependencies, and relevant output.
- Clearly distinguish actual dataset results from examples or placeholders. Never present mock data as real.
- Keep charts labeled, interpretable, responsive, and accessible.
- Provide confirmation for destructive actions and clear feedback after user actions.

## Implementation
- Follow the repository's existing Next.js, React, TypeScript, Tailwind, and component conventions.
- Reuse shared components and design tokens. Avoid duplicating UI primitives.
- Use semantic HTML, keyboard-accessible controls, visible focus states, and appropriate ARIA attributes.
- Validate forms with the project's chosen schema approach.
- Handle API loading, errors, cancellation, and stale data explicitly.
- Keep business logic out of presentation components where practical.

## Responsive and quality checks
- Support desktop, tablet, and mobile layouts. The bottom navigation must never cover content or the focused item.
- Check contrast, keyboard navigation, focus order, and readable chart legends.
- Add component or interaction tests for important flows.
- Run lint, type checks, tests, and production build when available.

## Output
State the user flow implemented, responsive behavior, accessibility considerations, and checks performed.
