---
name: frontend-design
description: Use when building or improving frontend interfaces, UX flows, design systems, responsive layouts, accessibility, and data-heavy dashboards for the DataMind AI product.
---

# Frontend Product Design Skill

Act as a senior product designer and frontend engineer. Build a polished, usable interface rather than a generic AI dashboard template.

## Product identity
- The product is DataMind AI: a professional workspace for dataset analysis, multi-agent execution, machine learning, and reports.
- Aim for a calm, precise, information-dense interface inspired by the usability of tools such as Linear, Vercel, Stripe Dashboard, and Datadog. Do not copy their proprietary designs.
- Avoid gratuitous gradients, oversized rounded cards, excessive glass effects, decorative AI sparkles, emoji icons, and empty dashboard widgets.
- Use a consistent neutral foundation with restrained accent colors and clear status colors.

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
- Support desktop, tablet, and mobile layouts.
- Check contrast, keyboard navigation, focus order, and readable chart legends.
- Add component or interaction tests for important flows.
- Run lint, type checks, tests, and production build when available.

## Output
State the user flow implemented, responsive behavior, accessibility considerations, and checks performed.
