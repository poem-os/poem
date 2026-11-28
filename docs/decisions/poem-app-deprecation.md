# Deprecate poem-app in favour of AWB

- **Status**: Accepted
- **Date**: 2026-04-10
- **Deciders**: David Cruwys
- **Supersedes**: the implicit assumption in the current installer that every POEM-enabled project needs a local Astro server
- **Related**: `~/dev/ad/apps/awb/CONTEXT.md` (AWB system context), `packages/poem-app/`, `packages/poem-core/tasks/{new,refine,test,validate}-prompt.yaml`

---

## Context

POEM OS currently ships two installable packages:

- **`poem-core`** — the framework proper: agents (Alex, Oscar, Penny), workflow definitions, skills, tasks, config, the principles library. Every POEM-enabled project consumes this.
- **`poem-app`** — an Astro HTTP server meant to be installed alongside `poem-core` into every target project, binding to `localhost:9500` (or `9990` as configured) and exposing:
  - `POST /api/prompt/render` — Handlebars template rendering
  - `POST /api/schema/extract` — placeholder + output schema extraction from templates
  - `POST /api/schema/validate` — AJV-style validation of data against a schema
  - `POST /api/mock/generate` — mock data generation from a schema
  - `POST /api/chain/execute` — a workflow chain executor

The original intent was that Penny's prompt-engineering workflows (and eventually all of POEM's workflow execution) would call these endpoints — a local service layer that every agent could lean on for render/schema/validation primitives.

In practice, after ~6 months of development and field use, poem-app has turned out to be dead weight for almost every consumer:

1. **Oscar (workflow orchestrator) does not call poem-app.** Workflow execution is entirely agent-interpreted. Oscar walks the YAML, reads and writes files, asks the human for input, and never touches an HTTP endpoint.
2. **Alex (workflow architect) does not call poem-app.** Alex generates YAML from conversation. No render, no schema validation against a running server.
3. **The chain executor has zero callers.** `POST /api/chain/execute` was built as a speculative runtime for future workflow execution. Nothing in `poem-core` references it. Nothing in any field project references it. It is unreachable code.
4. **The provider integration layer is 100% unbuilt.** There is no LLM provider wiring, no queue, no persistence model worth speaking of.
5. **Penny is the only real consumer** — and only for four commands (`*new`, `*refine`, `*test`, `*validate`) that call `/api/prompt/render`, `/api/schema/extract`, `/api/schema/validate`, `/api/mock/generate`. In practice even these calls fail silently in field projects because users don't run the Astro server locally and don't want to.
6. **Installing poem-app into every client project is a significant tax.** ~15k LOC, ~330 node_modules packages, an .env file, a dev server the user is expected to start. None of this is load-bearing for 95% of what the user actually does with POEM.

Meanwhile, a new application — **Agent Workflow Builder (AWB)** at `~/dev/ad/apps/awb` — is landing with a design that subsumes almost every ambition that poem-app was reaching for, and does so with a dramatically cleaner architecture.

---

## What AWB delivers

From `~/dev/ad/apps/awb/CONTEXT.md`:

AWB is a TypeScript monorepo that lets developers define multi-step AI + human SOPs as typed YAML workflows, compile them into a portable runtime contract (the **Workflow Object Model**, WOM), and execute them across four delivery modes — **managed**, **manual** (copy/paste), **delegated**, or **headless** — without rewriting workflow logic per surface.

Core abstractions:

- **`WorkflowDefinition`** — authored YAML, the authoring surface.
- **`WOM` (Workflow Object Model)** — the compiled, portable runtime contract. A `WomPackage` contains typed nodes, explicit transitions, bundles, a mapping registry, a state contract, and an `executionCapabilities` block. **WOM is the load-bearing abstraction.** YAML never reaches the runtime; the compiler erases it.
- **`StateProvider<S>`** — a generic async interface that decouples where state lives from how the engine runs. In-memory, session-scoped, snapshot-capable, or host-owned (Supabase, etc.).
- **`ExecutionMode`** — a discriminated union (`managed | manual | delegated | headless`) that governs the host contract. Mode is not a flag; it is a complete capability declaration.
- **SDK / `WorkflowController`** — the public host-facing API. Wraps a `WomPackage` + `RunHandle`, emits typed view models and `SdkEvent`s, exposes a `NavigationController`. Host applications consume only the SDK.

Build state: Waves 1–6 complete, 557 tests passing, all packages typecheck clean. The compiler, runtime, SDK, and a proof-of-concept harness all exist and work against canonical fixtures.

### Where AWB overlaps with poem-app

| poem-app intent | AWB reality |
|---|---|
| Execute workflows (via `/api/chain/execute`) | The **runtime** executes a `WomPackage` against a `StateProvider`, with pause/resume, checkpoints, gates, bundles, and typed transitions. This is the entire Wave 3 deliverable. |
| Surface workflow state to a UI | The **SDK** emits typed `SdkEvent`s and view models for every node kind. A harness consumes these today. |
| Support human-in-the-loop flows | **Managed mode** and **manual mode** are first-class execution modes. Manual mode is specifically designed for the copy/paste-into-ChatGPT workflow that POEM's agent-interpreted model emulates by hand today. |
| Be portable — run in a server, a browser, a headless job | WOM is portable by design. The runtime contract is the same whether the host is an HTTP server, a React app, or a headless worker. `ExecutionMode` is the seam. |
| Provide render/schema/validate services | **Not yet directly exposed**, but the compiler pipeline already does template asset resolution and schema enforcement. The primitives are in-process in the AWB packages; surfacing them as cloud endpoints is a follow-on delivery. |

Put bluntly: **poem-app was trying to become a workflow runtime with a thin service layer bolted on. AWB is a real workflow runtime, built contract-first, with execution modes as a primary abstraction.** Every architectural decision AWB has made (WOM as canonical truth, StateProvider as seam, mode as typed contract, SDK as view-model layer) is the version of the same problem that poem-app never reached.

Keeping poem-app alongside AWB would mean maintaining two half-built runtimes. That is not a defensible position.

---

## Decision

**Deprecate `poem-app` from POEM OS.** Remove it from the install path, stop shipping it into field projects, and migrate Penny's remaining dependencies onto either (a) AWB-hosted services when they become available or (b) graceful in-context degradation in the meantime.

### Rationale

1. **AWB supersedes poem-app's core goal** (workflow execution). The chain executor and any future execution work that poem-app would have attempted now belongs in AWB. Building it twice is waste.
2. **poem-app's actual usage surface is tiny** — four endpoints used by one agent (Penny) for four commands. That is not a server; that is a library.
3. **Installing an Astro dev server into every client project is a terrible tax** for a feature that 95% of users never invoke. POEM should install a markdown/YAML framework and nothing more.
4. **Graceful degradation is already the right answer** for agent-interpreted workflows. Oscar does not fail when files are missing; he asks. Penny can do the same — render a template in-context using her own Handlebars knowledge, validate schemas by inspection, generate mock data by construction. An HTTP call is not required for any of this to work; it was a convenience that turned into a dependency.
5. **AWB will likely host the same primitives later**, as a single cloud-hosted API callable via bearer token. When that lands, Penny switches from "degrade in-context" to "call AWB" — a one-line change per task step. The deprecation does not foreclose that future; it clears the decks for it.

---

## Forward path for Penny

Penny's current HTTP dependencies (in `packages/poem-core/tasks/{new,refine,test,validate}-prompt.yaml` and the `skills/` that reference them) are being updated to two-mode operation:

### Mode 1 — In-context degradation (now, default)

At every step that previously called a poem-app endpoint, Penny performs the operation herself using her LLM capabilities:

- **`/api/prompt/render`** → Penny reads the template file, interpolates the data mentally, and presents the rendered output to the user. Handlebars is a small enough language that an LLM with the template and the data in context can render it correctly for the purposes of preview.
- **`/api/schema/extract`** → Penny reads the template, extracts `{{placeholder}}` references, parses `<!-- Expected Output: ... -->` comments, and writes the v2.0 schema JSON directly.
- **`/api/schema/validate`** → Penny reads both the schema and the candidate data and reports mismatches inline.
- **`/api/mock/generate`** → Penny reads the schema and generates a plausible example JSON document based on field names, types, and context.

This is not a regression — it is how Penny would have been doing the work if poem-app had never existed. The HTTP endpoints were a convenience for deterministic local execution, not a correctness requirement.

### Mode 2 — AWB cloud API (future)

When AWB exposes render/schema/mock services as a cloud API (a follow-on AWB wave, not scoped here), Penny's task steps will be updated to:

- Read `AWB_API_URL` and `AWB_API_TOKEN` from the project's `.env` or config.
- If configured, call AWB's endpoint with a bearer token.
- If not configured, fall back to Mode 1 (in-context).

The transition is a per-task-step edit; no framework-level plumbing is required.

---

## What gets deprecated or removed from POEM

### Immediate (this change)

- **`packages/poem-app/`** — mark as deprecated in its README; remove from the `install.js` install path so new installations no longer receive it; leave the package in the repo for one release cycle for any in-flight users.
- **`packages/poem-core/tasks/new-prompt.yaml`** — steps that call `/api/schema/extract` and `/api/prompt/render` updated to in-context operation.
- **`packages/poem-core/tasks/refine-prompt.yaml`** — `/api/prompt/render` calls updated.
- **`packages/poem-core/tasks/test-prompt.yaml`** — `/api/prompt/render` and `/api/schema/validate` calls updated.
- **`packages/poem-core/tasks/validate-prompt.yaml`** — `/api/schema/extract`, `/api/schema/validate`, `/api/helpers` calls updated.
- **`packages/poem-core/skills/preview-with-data.md`** — rewritten to describe in-context rendering.
- **`packages/poem-core/skills/check-my-prompt.md`** — rewritten to describe in-context validation.
- **`packages/poem-core/skills/generate-schema.md`** — rewritten to describe in-context schema extraction.
- **`packages/poem-core/commands/agents/penny.md`** — note that server-backed preview/mock-gen features are in transition to AWB and can be approximated in-context today.

### Deferred (separate task for the POEM maintainer)

- **`bin/install.js`** — remove the `.poem-app/` install step entirely. Out of scope for this document; David will own the installer change directly.
- **`packages/poem-app/` deletion** — defer one release cycle; then delete the package outright.
- **Field projects** — projects with `.poem-app/` already on disk (e.g., `growth-intelligence`) should `git rm -rf .poem-app/` in a standalone commit. (Already done for growth-intelligence as of this ADR.)

### Retained

- **`poem-core`** in its entirety. The framework — agents, workflows, skills, principles, config — is unchanged.
- **Penny as an agent.** Her command surface (`*new`, `*refine`, `*test`, `*validate`) does not change. Only the internal implementation of her tasks shifts from HTTP calls to in-context work.

---

## Consequences

### Positive

- POEM installs become dramatically lighter. A field project no longer needs an Astro dev server, ~330 node_modules packages, or an .env file just to use Penny.
- No two-runtime maintenance burden. Workflow execution ambitions consolidate in AWB, where they are being built correctly.
- Penny becomes more robust, not less. An in-context implementation has zero runtime dependencies and cannot fail with "connection refused".
- Clears the path for AWB cloud API integration. When AWB exposes hosted render/schema/mock endpoints, Penny can opt into them via config without any framework surgery.

### Negative / open questions

- **Handlebars fidelity in-context**. Penny's rendering will be an LLM simulation of Handlebars, not a deterministic execution. For complex templates with custom helpers this may drift. Mitigation: mark rendered output as "preview (in-context, approximate)" so users don't assume bit-exact equivalence with a real renderer. Users who need exact rendering should run the template against `handlebars` directly.
- **Schema validation fidelity**. Same concern. AJV is stricter than an LLM. Mitigation: for formal validation, recommend users run AJV in their own toolchain; Penny's validation is a smart lint, not a compliance gate.
- **Loss of the poem-app test suite**. poem-app has ~30 unit/integration tests that exercise the render/schema/validate/mock endpoints. These will be retired with the package. The behaviours they exercise will be covered by AWB's compiler and runtime tests when the cloud API lands.
- **Migration signal for existing users**. Anyone running `.poem-app/` in a client project today will receive a deprecation notice in the README and, eventually, a broken installer. A one-line `git rm -rf .poem-app/` is the fix.

### Resolved questions

4. **Oscar as AWB event consumer (resolved 2026-04-10).** AWB's `SdkEvent` system bubbles execution events up to the host for human interception — but what if the "human" is replaced by Oscar? AWB's `headless` execution mode already anticipates this: a host that processes events programmatically, makes decisions on behalf of the human, and drives the workflow forward without a UI. Oscar running as an AWB event consumer would give him a typed, contract-enforced execution surface instead of agent-interpreted YAML walking. He receives a WOM, consumes events (`step:ready`, `input:required`, `gate:pending`), decides, and drives the `NavigationController`. The workflow logic lives in AWB; Oscar provides the agentic decision layer. This is not the same as AWB's `manual` mode (which is copy/paste for a human) — this is closer to `delegated` or `headless` mode where Oscar is the delegate. **This is a future Oscar integration story, not scoped here, but it is the natural evolution and should inform how Oscar's task YAML is structured going forward — keep it thin and declarative so migration is clean.**

5. **Handlebars fidelity (resolved 2026-04-10).** In-context LLM simulation of Handlebars is acceptable — it was always LLM-simulated in practice anyway (poem-app was never reliably running in field projects). For now, Penny marks rendered output as "preview (in-context, approximate)". Future mitigation: a Handlebars linter could be added to AWB as a lightweight in-process validation step that Penny calls after generating or modifying a template. This would catch syntax errors and undefined-helper references without requiring a full render pipeline. A thin `handlebars.parse()` + registered-helper check is a small addition to AWB's compiler tooling. Not scoped here but worth tracking as an AWB enhancement request.

### Remaining open questions

1. **Timeline for installer removal.** Should `bin/install.js` drop the `.poem-app/` step immediately, or after one more release that flags it as deprecated? *(David-owned; not scoped here.)*
2. **AWB cloud API scope.** When AWB exposes hosted services, which endpoints first — `render`, `schema/extract`, both, or the full set? This affects how eagerly Penny's Mode 2 fallback is wired. *(Depends on AWB roadmap.)*
3. **Package deletion timeline.** Is one release cycle enough before `packages/poem-app/` is removed from the repo entirely? *(David-owned; not scoped here.)*

---

## Alternatives considered

### Keep poem-app and wire it to AWB as a local proxy

Rejected. This preserves the worst of both worlds — an Astro server shipped into every client project that forwards to a cloud API. The local server adds zero value once AWB's cloud services exist, and the install tax remains.

### Make poem-app optional and document how to run it

Rejected. poem-app is already optional in practice (nothing enforces the server is running), and documenting the optionality does nothing to reduce the install surface or the maintenance cost. The endpoints are not pulling their weight.

### Replace poem-app with a thin in-process library

Considered. A `@poem/render` library that Penny imports would give deterministic Handlebars rendering without an HTTP server. This is a reasonable intermediate — but it still requires POEM to own Handlebars + AJV as runtime dependencies, and it duplicates what AWB's compiler already does. Deferred: if in-context degradation proves insufficient and AWB's cloud API is delayed, revisit this as Plan C.

### Wait for AWB cloud API before deprecating

Rejected. poem-app is a net negative *today* — it adds install tax, it is never called, and it misdirects new contributors into thinking POEM has a runtime when it does not. Waiting on AWB couples the cleanup to an external timeline; in-context degradation is good enough to start the cleanup now.

---

## Status tracking

- [x] ADR written and accepted
- [x] `growth-intelligence` client project: `.poem-app/` removed (commit `20e0853`)
- [x] Penny tasks and skills updated for in-context operation
- [x] `penny.md` agent definition updated with transition note
- [x] Q4 resolved: Oscar as AWB headless event consumer — documented above, future story
- [x] Q5 resolved: Handlebars fidelity — LLM simulation acceptable; future AWB linter noted
- [ ] `packages/poem-app/README.md` marked deprecated (separate change, David-owned)
- [ ] `bin/install.js` updated to skip `.poem-app/` install (separate change, David-owned)
- [ ] `packages/poem-app/` deleted after one release cycle (separate change)
- [ ] AWB cloud API scope and timeline confirmed (requires AWB roadmap)
- [ ] Penny Mode 2 (AWB cloud API) wiring added once endpoints exist
- [ ] AWB enhancement: Handlebars linter (thin `handlebars.parse()` + helper check) as future AWB compiler addition, callable from Penny
