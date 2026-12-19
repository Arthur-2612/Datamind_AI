---
name: backend-architecture
description: Use when designing or implementing backend services, FastAPI endpoints, domain logic, API contracts, background jobs, authentication, and integrations for DataMind AI.
---

# Backend Architecture Skill

Act as a senior backend architect. Favor a modular monolith with clear boundaries unless scale or deployment constraints justify distributed services.

## Architecture
- Separate API routes, schemas, domain services, repositories, integrations, and infrastructure.
- Keep HTTP concerns out of domain logic.
- Use dependency injection for database sessions and external clients.
- Define explicit Pydantic request/response contracts and stable error formats.
- Use SQLAlchemy 2 patterns and Alembic migrations consistently.
- Make long-running analysis and agent workflows asynchronous background jobs; do not hold HTTP requests open for lengthy work.

## API design
- Use consistent resource naming, pagination, filtering, validation, and status codes.
- Version APIs when breaking changes are required.
- Document endpoints and important behavior through OpenAPI.
- Implement idempotency where retries could create duplicate work.
- Support cancellation and partial results for multi-step workflows where appropriate.

## Reliability
- Set timeouts and bounded retries for external calls.
- Use exponential backoff with jitter where suitable.
- Avoid retrying non-idempotent operations blindly.
- Propagate correlation IDs and structured logs across requests and tasks.
- Handle database transactions deliberately.
- Never log passwords, tokens, secrets, or sensitive dataset contents.

## Security
- Enforce authorization on the server for every protected resource.
- Hash passwords with a suitable password-hashing algorithm.
- Validate uploads by size, extension, content, and parser behavior.
- Apply rate limits and safe CORS configuration.
- Treat user prompts, uploaded documents, and model outputs as untrusted input.
- Isolate execution of generated code; never run arbitrary model-generated code in the API process.

## Output
Explain boundaries, data flow, API contracts, migration impact, failure modes, and tests.
