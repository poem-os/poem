# POEM + Agent Workflow Builder (AWB) Integration

- **Status**: Planning — AWB Waves 1–6 complete; integration not yet started
- **Date**: 2026-04-10
- **Related**: `docs/decisions/poem-app-deprecation.md`, `~/dev/ad/apps/awb/CONTEXT.md`

---

## What AWB Is

Agent Workflow Builder (AWB) is a TypeScript monorepo that lets developers define multi-step AI + human SOPs as typed YAML workflows, compile them into a portable runtime contract (the **Workflow Object Model**, WOM), and execute them across four delivery modes without rewriting workflow logic per surface.

**Build state as of 2026-04-10**: Waves 1–6 complete, 557 tests passing. The compiler, runtime, SDK, and a proof-of-concept harness all exist and work against canonical fixtures.

### Core abstractions

- **`WorkflowDefinition`** — authored YAML, the human-facing authoring surface. Compiled away at runtime.
- **`WOM` (Workflow Object Model)** — the compiled, portable runtime contract. A `WomPackage` contains typed nodes, explicit transitions, bundles, a mapping registry, a state contract, and an `executionCapabilities` block. **WOM is the load-bearing abstraction** — YAML never reaches the runtime.
- **`StateProvider<S>`** — a generic async interface (`get/set/delete/exists`) that decouples where state lives from how the engine runs. Implementations: in-memory, session-scoped, snapshot-capable, Supabase-backed.
- **`ExecutionMode`** — a typed discriminated union (`managed | manual | delegated | headless`) that governs the full host contract. Mode is not a flag; it is a capability declaration.
- **`SDK / WorkflowController`** — the public host-facing API. Wraps a `WomPackage` + `RunHandle`, emits typed `SdkEvent`s and view models (`StepViewModel`, `GateViewModel`, etc.), exposes a `NavigationController`. Hosts consume only the SDK — never the runtime directly.

### Execution modes

| Mode | What it means | Who/what drives it |
|------|--------------|-------------------|
| `managed` | Full human-in-the-loop with UI | A host application rendering SDK view models |
| `manual` | Copy/paste-into-ChatGPT pattern | A human reading rendered step text and pasting into an AI interface |
| `delegated` | A trusted agent executes on behalf of the human | An AI agent (e.g. Oscar) consuming SDK events and making decisions |
| `headless` | Fully autonomous, no human intervention | A background job or agent with no UI |

---

## How AWB Relates to POEM

### What AWB supersedes

POEM currently has two execution layers, both informal:

1. **Oscar's agent-interpreted YAML walking** — Oscar reads workflow YAML, interprets the steps conversationally, asks the human for approval, writes outputs. No typed contract, no formal state, no execution modes.
2. **poem-app's chain executor** (`/api/chain/execute`) — a speculative Astro-based runtime that was never wired to any agent. Now deprecated (see `docs/decisions/poem-app-deprecation.md`).

AWB replaces both. The WOM + runtime + SDK is the workflow execution infrastructure POEM was reaching for.

### What POEM contributes to AWB

POEM's strengths are on the **authoring and prompt-engineering side**:
- Alex designs workflows (generates workflow YAML + usage guides)
- Penny engineers and validates individual prompts (schema, templates, mock data)
- The `prompts/` library provides reusable, versioned prompt files
- The `poem-core` principles and best-practice data inform prompt quality

These are upstream of AWB's compiler — POEM produces the workflow YAML and `.hbs` prompt templates that AWB compiles into WOM.

### The full pipeline with both systems

```
Lars/David author workflow goals
        ↓
Alex (POEM agent) designs WorkflowDefinition YAML
        ↓
Penny (POEM agent) authors/refines .hbs prompt templates + schemas
        ↓
AWB Compiler compiles YAML + prompt assets → WomPackage
        ↓
AWB Runtime executes WomPackage against a StateProvider
        ↓
AWB SDK emits SdkEvents + ViewModels
        ↓
Host (UI, Oscar, or headless job) drives execution
```

---

## Oscar as AWB Event Consumer

This is the most important integration story. Oscar currently walks YAML manually as a conversational agent. The natural evolution is for Oscar to become an **AWB event consumer** — an agent that drives the AWB SDK programmatically rather than interpreting YAML in conversation.

### How it would work

AWB's `SdkEvent` stream bubbles typed events for every execution moment:
- `step:ready` — a step is ready to execute
- `input:required` — the workflow needs data from outside
- `gate:pending` — a human (or agent) must approve before proceeding
- `checkpoint:saved` — state has been persisted
- `workflow:complete` — all steps done

These events were designed for a **human host** to intercept and render. But there is nothing human-specific about the interface — a sufficiently capable agent can consume the same events and drive the `NavigationController` forward.

### Oscar in `delegated` or `headless` mode

| Oscar behaviour | AWB mode | Description |
|----------------|----------|-------------|
| Oscar runs a workflow, checks in with Lars at gates | `delegated` | Oscar drives step execution autonomously; at `gate:pending` events, Oscar presents the gate to Lars and waits for approval before calling `controller.approve()` |
| Oscar runs a fully automated workflow | `headless` | Oscar consumes all events and drives forward without a UI surface; only fails out when genuinely ambiguous |
| Oscar runs with full human oversight | `managed` | Oscar presents step-by-step view models to Lars; Lars triggers each transition manually |

### What this unlocks

- **Lars gets a clean approval loop** without Oscar having to simulate one in conversation. The gate contract is typed and enforced at the AWB level.
- **Oscar becomes stateless between sessions** — all execution state lives in AWB's `StateProvider`, not in Oscar's conversation context. A session can be resumed from any checkpoint by any Oscar instance.
- **Workflows become auditable** — every state transition is recorded by AWB's runtime, not held in a chat log.
- **Oscar can operate on production-grade workflows** authored by Alex and compiled by AWB — not just the ad-hoc YAML he walks today.

### What this requires from AWB

AWB would need to expose an Oscar-compatible interface — likely:
1. A way for Oscar to subscribe to the `SdkEvent` stream (server-sent events, webhook, polling endpoint, or direct SDK call from a Node process Oscar controls)
2. A way for Oscar to call `NavigationController` actions (`proceed`, `approve`, `reject`, `provide-input`) via API
3. Oscar's task YAML updated to describe event handling rather than YAML walking

This is a Wave 7+ AWB story combined with an Oscar evolution story in POEM. Not scoped here — but the architecture is already compatible.

---

## Penny and AWB's Cloud API

Penny currently operates in **in-context degradation mode** — she simulates Handlebars rendering and schema extraction using her LLM capabilities rather than calling a running server (poem-app has been deprecated).

When AWB exposes render/schema/mock services as a cloud API:

1. Penny reads `AWB_API_URL` and `AWB_API_TOKEN` from the project `.env` or config
2. If configured: calls AWB's endpoint with a bearer token
3. If not configured: falls back to in-context mode (current behaviour)

### Future: Handlebars linter in AWB

A Handlebars linter (`handlebars.parse()` + registered-helper existence check) added to AWB's compiler tooling would give Penny a deterministic validation step without a full render pipeline. Penny could call this after generating or modifying a template to catch syntax errors and undefined-helper references before they reach the LLM rendering step. This is a small AWB enhancement — not scoped now, worth tracking.

---

## Migration Path

### Phase 1 (now)
- Oscar continues agent-interpreted YAML walking (current behaviour)
- Penny operates in in-context mode (current behaviour, poem-app deprecated)
- Alex generates workflow YAML that is AWB-compatible in structure (forwards-compatible authoring)

### Phase 2 (when AWB cloud API lands)
- Penny switches from in-context to AWB cloud API for render/schema/mock
- A thin config layer in `poem-core` resolves `AWB_API_URL` + `AWB_API_TOKEN`

### Phase 3 (when Oscar-AWB integration is scoped)
- Oscar's task YAML is updated to describe event-consumption patterns
- Oscar gets an AWB execution mode selector (`managed | delegated | headless`)
- Checkpoint/resume lives in AWB's `StateProvider`, not in Oscar's conversation

### Phase 4 (full integration)
- Alex produces `WorkflowDefinition` YAML that feeds directly into AWB's compiler
- The Alex → AWB compiler → WOM → Oscar/SDK pipeline is the production execution path
- POEM's role becomes authoring tooling; AWB owns runtime

---

## Open Questions

- **AWB cloud API timeline** — which endpoints first (render, schema/extract, full set)?
- **Oscar event consumer** — should this be built as an AWB integration (Oscar calls the SDK) or as an AWB host adapter (a thin Node process Oscar can call)?
- **Workflow YAML compatibility** — are Alex's current YAML definitions close enough to `WorkflowDefinition` that the compiler can consume them with minor mapping, or does Alex need a new output schema?
- **StateProvider for Lars's use case** — in-memory is fine for a single session; but if Lars's pipeline runs across days (Phase I one day, Phase II the next), which `StateProvider` implementation is right?
