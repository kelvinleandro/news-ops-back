# NewsOps Back — AI Newsroom Fact-Checking & Verification Copilot

Backend built with **NestJS 12**, **LangGraph / LangChain**, **PostgreSQL + `pgvector`**, **BullMQ + Redis**, **MCP Client**, and **Server-Sent Events (SSE)** simulating an internal fact-checking and editorial verification platform for a major newsroom (inspired by Globo / G1 workflows).

Instead of a generic chatbot, this system executes a **stateful multi-agent verification pipeline** on raw journalistic drafts (**text or PDF**), grounding every verdict in real editorial archive memory (RAG), external Brazilian news portals via **Model Context Protocol (MCP)**, and public government APIs (**IBGE**, **Câmara dos Deputados**, optional **Portal da Transparência**) — finishing with **Human-in-the-Loop** editorial sign-off, role-based access control (`REPORTER` vs. `EDITOR`), immutable audit trails, and automated **Langfuse + OpenTelemetry** LLM/agent observability.

> **Frontend Companion Repository:** [kelvinleandro/news-ops-front](https://github.com/kelvinleandro/news-ops-front) — web interface for the newsroom verification panel consuming this API and its real-time SSE stream.

---

## Architecture & Multi-Agent Pipeline

```mermaid
flowchart LR
  Client["Frontend / Swagger"] -->|POST /verifications or /upload| API["NestJS 12 API"]
  API -->|202 Accepted + Enqueue| Queue["BullMQ + Redis"]
  Queue --> Worker["VerificationProcessor"]
  Worker -->|SSE Progress| SSE["GET /verifications/:id/events"]

  subgraph LangGraph["LangGraph StateGraph"]
    A["1. Claim Extractor<br/>(Zod Structured Output)"] --> B["2. Editorial Memory<br/>(pgvector RAG)"]
    B --> C["3. Official & News Sources<br/>(MCP Client + IBGE + Câmara)"]
    C --> D["4. Legal Risk Reviewer<br/>(Defamation / Right of Reply)"]
  end

  Worker --> LangGraph
  LangGraph -->|OTel Traces| Langfuse["Langfuse Observability<br/>(Prompts · Tools · Tokens · Cost)"]
  LangGraph --> DB[("PostgreSQL 16 + pgvector<br/>claims · evidences · legal_flags<br/>audit_logs")]
  DB --> Review["Human-in-the-Loop Review<br/>REPORTER / EDITOR RBAC"]
```

### The 4 Specialized AI Agents

| Agent | Responsibility | Key AI Engineering Pattern |
| --- | --- | --- |
| **Claim Extractor** (`EXTRACTOR`) | Isolates atomic factual claims, entities, dates, numbers, and literal quotes from raw text or parsed PDFs. | Strict Zod `withStructuredOutput` |
| **Editorial Memory** (`EDITORIAL_MEMORY`) | Queries the internal newsroom archive in `pgvector` (cosine similarity + lexical boost) to surface prior coverage and **historical contradictions** with exact article citations. | RAG + grounding + `INSUFFICIENT_EVIDENCE` short-circuit |
| **Official & News Sources** (`OFFICIAL_SOURCES`) | Combines an **MCP Client** (`@langchain/mcp-adapters`) connected to an external Brazilian news portals MCP server (G1, Metrópoles, etc.) with real public APIs (**IBGE**, **Câmara dos Deputados**, optional **Portal da Transparência**). | Bounded tool-calling loop + graceful MCP degradation + anti-hallucination |
| **Legal Risk Reviewer** (`LEGAL_RISK`) | Flags calumny, defamation, unverified accusations, and missing right-of-reply (*"outro lado"*), classifying risk as `LOW`, `MEDIUM`, or `HIGH`. | Policy-driven risk classification tied to RBAC approval gates |

---

## Key Engineering Highlights

- **Asynchronous Job Processing:** `POST /verifications` and `POST /verifications/upload` return `202 Accepted` immediately and enqueue idempotent BullMQ jobs with exponential backoff.
- **Real-Time Progress Streaming (SSE):** `GET /verifications/:id/events` emits live stage transitions (`EXTRACTING_CLAIMS` → `CHECKING_ARCHIVE` → `CHECKING_OFFICIAL_SOURCES` → `ASSESSING_LEGAL_RISK` → `AWAITING_REVIEW`).
- **Human-in-the-Loop & Lightweight RBAC:** Seeded `REPORTER` and `EDITOR` accounts using HS256 JWT (`jose`) and timing-safe `crypto.scrypt` password verification. Verifications flagged with `overallLegalRisk = HIGH` **block `REPORTER` approval (`403 Forbidden`)** and require `EDITOR` sign-off.
- **Immutable Audit Trail:** `audit_logs` is strictly append-only, recording a snapshot of what the AI suggested (`aiSnapshot`) alongside the human decision (`humanDecision`), actor, role, and rationale.
- **Automated AI Observability (Langfuse + OpenTelemetry):** Every LangGraph execution attaches an isolated `@langfuse/langchain` `CallbackHandler` (grouped by `sessionId: verificationId` and `userId`) backed by `@langfuse/otel` + `NodeTracerProvider`, automatically capturing all 4 nodes, prompts/completions, tool inputs & raw outputs, latency, tokens, and cost — with graceful no-op when `LANGFUSE_ENABLED=false`.

---

## Tech Stack

- **Runtime & Language:** Node.js 24 (ESM), TypeScript 6
- **Backend Framework:** NestJS 12, `StandardSchemaValidationPipe` (Zod v4), `@nestjs/swagger`
- **Database & Vector Search:** PostgreSQL 16 + `pgvector`, TypeORM (explicit migrations, `synchronize: false`)
- **Queue & Streaming:** Redis 7, BullMQ (`@nestjs/bullmq`), Native NestJS SSE
- **AI & Tooling:** LangGraph (`@langchain/langgraph`), LangChain OpenAI (`@langchain/openai`), `@langchain/mcp-adapters`, Langfuse (`@langfuse/langchain`, `@langfuse/otel`, `@opentelemetry/sdk-trace-node`), `unpdf`
- **Testing & Quality:** Vitest 4, Supertest 7, `oxlint --type-aware`, Prettier 3

---

## Quick Start (Local Docker)

### 1. Configure Environment Variables

```bash
cp .env.example .env
```

Edit `.env` and set your `OPENAI_API_KEY` (and optional external MCP server settings).

### 2. Run Everything with Docker Compose

```bash
docker compose up --build
```

This starts `postgres` (`pgvector/pgvector:pg16`), `redis` (`redis:7-alpine`), and `news-ops-back`, automatically running migrations and idempotent seeds on startup.

### Or Run Infra in Docker + API in Watch Mode (Dev)

```bash
docker compose up -d postgres redis
npm install
npm run migration:run
npm run db:seed
npm run start:dev
```

- **Swagger UI:** `http://localhost:3000/docs`
- **Healthcheck:** `GET http://localhost:3000/health`

---

## Seed Credentials (Local Demo)

| Role | Email | Password | Permissions |
| --- | --- | --- | --- |
| `REPORTER` | `reporter@newsops.local` | `Reporter123!` | Submit text/PDF verifications, view SSE/results, approve `LOW`/`MEDIUM` risk |
| `EDITOR` | `editor@newsops.local` | `Editor123!` | All reporter permissions + ingest archive articles + approve `HIGH` risk + reject verifications |

The seed also loads 4 curated Brazilian journalistic articles into `editorial_articles` / `editorial_chunks` (including a 2024 interview with *Secretário Carlos Mendes* designed to demonstrate RAG historical contradiction detection).

---

## External News MCP Server Integration

To connect your external Brazilian news portals MCP server (via `stdio` or `http`), configure `.env`:

```env
MCP_NEWS_ENABLED=true
MCP_NEWS_TRANSPORT=stdio
MCP_NEWS_COMMAND=uv
MCP_NEWS_ARGS=["--directory", "/path/to/news-mcp", "run", "python", "-m", "src.server"]
```

If the MCP server is disabled or unreachable, `McpNewsClientService` logs a warning and degrades gracefully so the verification pipeline continues with official APIs and internal RAG.

---

## API Endpoints

| Method | Endpoint | Auth / Role | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Checks API, PostgreSQL, and Redis health |
| `POST` | `/auth/login` | Public | Authenticate with email/password, returns HS256 JWT |
| `GET` | `/auth/me` | Authenticated | Current authenticated user profile |
| `POST` | `/archive/articles` | `EDITOR` | Ingest article into `pgvector` archive (chunking + embeddings) |
| `GET` | `/archive/search?q=...` | Authenticated | Semantic + lexical search over the editorial archive |
| `POST` | `/verifications` | `REPORTER`, `EDITOR` | Submit raw text for async verification (`202 Accepted`) |
| `POST` | `/verifications/upload` | `REPORTER`, `EDITOR` | Upload PDF (`multipart/form-data`, max 10 MB, `202 Accepted`) |
| `GET` | `/verifications` | Authenticated | Paginated list of verifications (filter by `status` / `risk`) |
| `GET` | `/verifications/:id` | Authenticated | Full verification details, claims, evidences, legal flags & audit logs |
| `GET` | `/verifications/:id/events` | Authenticated | Real-time SSE stream of pipeline stage progress |
| `POST` | `/verifications/:id/review` | `REPORTER`, `EDITOR` | Submit Human-in-the-Loop decision (`HIGH` risk requires `EDITOR`) |
| `GET` | `/verifications/:id/audit` | Authenticated | Immutable chronological audit log (`aiSnapshot` vs. `humanDecision`) |

---

## Testing & Quality Commands

All automated unit and E2E tests are deterministic and mock external LLM/API boundaries (zero paid OpenAI calls in CI/test runs):

```bash
npm run lint        # oxlint --type-aware
npm run build       # nest build
npm test            # Vitest unit tests
npm run test:cov    # Unit tests with V8 coverage
npm run test:e2e    # Supertest E2E suite
```

---

## Project Structure

```text
src/
├── main.ts                # Bootstrap, CORS, shutdown hooks, Swagger (/docs)
├── app.module.ts          # Root module (BullMQ, global Zod pipe, exception filter)
├── config/                # Zod env validation & AppConfigModule
├── database/              # TypeORM DataSource, migrations, and idempotent seeds
├── common/                # Global HttpExceptionFilter
└── modules/
    ├── health/            # GET /health (Postgres + Redis)
    ├── auth/              # JWT auth, scrypt hashing, global guards & @Roles()
    ├── archive/           # Editorial RAG (chunking, OpenAI embeddings, pgvector)
    ├── agents/            # LangGraph StateGraph, 4 agents, Langfuse tracing, MCP client, IBGE/Câmara tools
    └── verifications/     # PDF parser, BullMQ worker, SSE stream, review & immutable audit API
```
