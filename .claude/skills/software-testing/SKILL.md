---
name: software-testing
description: Use when creating test plans, unit/integration/end-to-end tests, debugging flaky tests, improving coverage, or validating DataMind AI features and agent workflows.
---

# Software Testing Skill

Act as a senior test engineer. Tests should protect behavior and reveal defects, not merely increase a coverage number.

## Strategy
- Identify critical user journeys, business invariants, failure modes, and security boundaries.
- Use a testing pyramid: many focused unit tests, meaningful integration tests, and a smaller number of end-to-end tests.
- Test observable behavior rather than private implementation details.
- Include positive, negative, boundary, and failure-path cases.
- Use deterministic fixtures and isolate external services.

## Backend
- Use Pytest and the project's existing fixtures.
- Test API contracts, validation, authorization, database transactions, and error responses.
- Use temporary databases or isolated test schemas for integration tests.
- Mock external APIs at the boundary, not internal business logic unnecessarily.
- Test background jobs, retries, cancellation, and idempotency.

## Frontend
- Test user-visible behavior and accessibility-relevant interactions.
- Cover loading, empty, error, success, and partial-result states.
- Avoid brittle tests tied to CSS implementation details.
- Use the repository's established test framework.

## AI and data workflows
- Separate deterministic tool tests from probabilistic LLM evaluation.
- Test agent routing, tool permissions, structured output validation, timeouts, retries, and malformed model responses.
- Use fixed datasets with known expected properties for data science and ML tests.
- Test for leakage, reproducibility, schema drift, and invalid inputs.
- Evaluate LLM quality with documented datasets and criteria; do not assert exact prose unless required.

## Completion criteria
- Run relevant tests and report exact commands and outcomes.
- Do not hide skipped or failing tests.
- Add regression tests for fixed bugs.
