---
generated: 2026-04-10
generator: system-context
status: snapshot
sources:
  - CLAUDE.md
  - CONTEXT.md
  - README.md
  - package.json
  - packages/poem-core/poem-core-config.yaml
  - packages/poem-app/src/services/config/poem-config.ts
  - docs/architecture/high-level-architecture.md
  - packages/poem-core/data/poem-principles.md
  - packages/poem-core/data/prompt-best-practices.md
  - packages/poem-core/commands/agents/alex.md
  - packages/poem-core/commands/agents/penny.md
  - packages/poem-core/commands/agents/oscar.md
  - packages/poem-core/commands/agents/victor.md
  - packages/poem-core/commands/agents/felix.md
  - packages/poem-core/tasks/new-prompt.yaml
  - packages/poem-core/tasks/validate-prompt.yaml
  - packages/poem-core/skills/check-my-prompt.md
  - packages/poem-core/skills/generate-schema.md
  - packages/poem-core/skills/preview-with-data.md
  - packages/poem-core/docs/claude-md-guide.md
  - bin/install.js
  - context.globs.json
regenerate: "Run /appydave:system-context in the repo root"
---

# POEM — System Context

## Purpose

POEM is a prompt engineering framework that developers install into their projects via `npx poem-os install` to systematically create, validate, test, and chain AI prompts — giving prompts the same rigour as code (schemas, templates, mock data, versioning) rather than treating them as freeform strings.

## Core Abstractions

- **Prompt Template** — A Handlebars `.hbs` file defining an AI prompt with typed placeholder variables. The atomic unit of POEM. Everything else exists to support creating, validating, and running these. Templates are never called with raw strings — they always have a corresponding schema.

- **Schema (v2.0 co-located)** — A JSON file co-located with its `.hbs` template (same directory, same name) defining the input placeholders and expected output structure. Drives mock data generation, validation, and downstream data mapping. Schema is the contract; the template implements it.

- **Workflow** — A named isolated context grouping related prompts, schemas, mock data, and execution state under one directory tree. `poem-core-config.yaml` is the single source of truth for which workflow is active (`currentWorkflow`) and where its files live. Each workflow can reference external knowledge sources (local data dirs or second-brain paths) with priority-based conflict resolution.

- **Agent** — A Claude Code slash command persona that provides a structured, command-driven interface for interacting with POEM. Agents are thin YAML persona wrappers that delegate to workflow YAML files for their actual behaviour. Two are primary: **Alex** (designs workflows) and **Penny** (engineers prompts). Agents are not automated runners — they guide human-in-the-loop work.

- **Install Package** — The `poem-os` npm package (`npx poem-os install`) copies `packages/poem-core/` → `.poem-core/` and `packages/poem-app/` → `.poem-app/` into a target project. The source repo IS the package. What you develop in `packages/` is exactly what clients receive. `.poem-preserve` protects user content during updates.

## Key Workflows

### Creating a New Prompt (Penny *new)
1. Activate Penny: `/poem/agents/penny` in Claude Code
2. Run `*new` — Penny's `new-prompt.yaml` workflow elicits purpose, input fields, and name conversationally
3. Penny generates the Handlebars template at `poem/prompts/{name}.hbs` and a co-located v2.0 schema at `poem/prompts/{name}.json`
4. Optionally generate mock data and render a preview via the POEM API (`POST /api/prompt/render`)
5. Run `*validate` to check Handlebars syntax, schema alignment, and best-practice compliance
6. The prompt is ready to call from any application via the REST API

### Designing a Multi-Step Workflow (Alex *design)
1. Activate Alex: `/poem/agents/alex` in Claude Code
2. Run `*design` — Alex interviews you about workflow goals, existing prompts, data flow between steps
3. Alex generates a workflow YAML at `poem/workflows/{name}/{name}.yaml` with I/O contracts per step and a companion `{name}.usage.md` guide documenting testing modes and invocation patterns
4. Run `*validate` to check I/O compatibility between steps before attempting execution
5. Hand off to execution layer (Agent Workflow Builder for stateless production runs; Oscar for short interactive runs)

### Installing or Updating POEM in a Project
1. `cd` into target project, run `npx poem-os install`
2. Script detects existing installation, shows pre-install summary of what will change
3. Choose Merge (preserve user files) or Overwrite; script declares mode and version delta upfront
4. Install reports per-component counts: `2 updated, 32 unchanged, 0 added, 0 skipped` — only files with different content are written and listed
5. `.poem-preserve` rules protect `poem/` workspace content and `.poem-app/.env` throughout
6. Post-install: paste "## POEM Agents" section from `.poem-core/docs/claude-md-guide.md` into the project's `CLAUDE.md` so Claude knows which agents are available

### Validating and Refining a Prompt (Penny *refine + *validate)
1. Activate Penny and run `*refine {prompt-name}` — loads the template, renders it with test data, shows current output
2. Make targeted changes (one at a time — change one thing, observe, repeat)
3. Run `*validate` after each change: checks Handlebars syntax, placeholder-schema alignment, helper registration, and POEM best-practice rules
4. Run `*test` with adversarial data — minimal input, empty optionals, unusual characters — not just happy path
5. When the validation report shows no errors, the prompt is ready

## Design Decisions

- **The source repo IS the npm package**: `packages/poem-core/` and `packages/poem-app/` are published directly to npm as `poem-os`. There is no build step that transforms them. This means every change to those directories is a publishable change, and a version bump + `npm publish` is the entire release process. The tradeoff is that test files and dev artifacts ship in the package (known issue, ~867KB).

- **Agent files are thin persona wrappers, not logic containers**: Agents contain only identity, activation instructions, command routing, and dependency declarations. All actual workflow logic lives in `.yaml` task files and `.md` data/skill files. This means agents can be upgraded by replacing data files without touching the agent definition — and the same agent can behave differently in different projects by providing different reference material.

- **Co-located schemas (v2.0)**: Schemas live in the same directory as their template (`name.hbs` + `name.json`), not in a separate `/schemas/` folder. This was a deliberate migration from v1.0 (separate directory) because co-location makes the relationship explicit, reduces navigation friction, and ensures schemas can't drift out of sync with templates in separate directory trees.

- **Config service is the sole path resolver**: `poem-core-config.yaml` defines all workspace paths; the config service reads them and provides `resolvePath()` to all other components. Tasks and workflows reference config, never hardcode paths. This enables the dev/prod path swap (`dev-workspace/` ↔ `poem/`) by changing one env variable, not hunting through task files.

- **Oscar is stateful — Agent Workflow Builder is stateless**: Oscar accumulates full execution context across all steps in a session, which makes him practical for short interactive human-in-the-loop runs but impractical as a production execution backbone. The Agent Workflow Builder handles stateless, step-independent production execution. These are complementary, not competing tools.

- **POEM never calls LLMs**: The runtime renders Handlebars templates and generates mock data. Actual AI calls happen in the consuming application or through Oscar/the workflow builder. This keeps POEM a pure tooling layer — it can be tested, validated, and iterated without API keys or live model access.

- **Install script uses content hashing, not timestamps**: When updating an existing POEM installation, `copyDirectory()` compares file content (Buffer equality) before writing. Files with identical content are skipped and reported as `unchanged`, not `updated`. This makes install logs truthful — "2 updated, 32 unchanged" means exactly 2 files changed, not "32 files were touched."

## Non-obvious Constraints

- **Server must start from monorepo root, not from `packages/poem-app/`**: Running `npm run dev` inside `packages/poem-app/` breaks path resolution because relative paths in the config are resolved from the npm workspace root. Always use `npm run server` from the repo root. This catches people every time.

- **`npx poem-os install` not `npx poem install`**: The npm package name is `poem-os`, not `poem`. The CLI command is `poem-os`. There is no `poem` package or `poem install` command. Every installation attempt with the wrong name silently does nothing.

- **The Merge option preserves `poem/` and `.poem-app/.env`, not all user files**: Merge doesn't do a content-aware diff of user modifications to framework files — it protects specifically what `.poem-preserve` lists. If you've manually edited a `.poem-core/` framework file (not recommended), Merge will overwrite it. The preservation contract is for the `poem/` workspace, not for customised framework files.

- **`currentWorkflow` in `poem-core-config.yaml` controls what Penny sees**: Penny's `*new`, `*test`, and `*refine` commands resolve paths through the config service, which returns paths for the active workflow only. If `currentWorkflow` points to `youtube-launch-optimizer` but you're building prompts for a different workflow, you'll write files into the wrong directory. Use `*switch` or update `currentWorkflow` manually before working on a different workflow.

- **Victor and Felix are POEM development tools, not project tools**: Both agents are installed into every POEM project by the install script, but they serve POEM's own development process — Victor validates post-story implementations against the B72 YouTube workflow, Felix reports bugs back to central POEM. Client projects should ignore them; they appear in the slash commands list but have no utility in production project contexts.

- **The `claude-md-guide.md` section must be manually pasted into CLAUDE.md**: The install script outputs a reminder but does not auto-inject into `CLAUDE.md`. Until the agent documentation is in `CLAUDE.md`, Claude Code has no context about what the POEM agents do and won't proactively suggest them. This is a known friction point — auto-injection is a planned improvement.

## Expert Mental Model

- **Think in contracts, not in prompts**: Beginners write prompts, then figure out what data they need. Experts define the schema (input contract + output contract) first, then write the template to fulfil it. The schema is the design artefact — the template is just implementation. When a prompt behaves inconsistently, the first question is "is the output contract precise enough?" not "is the template wording right?"

- **The template is not the prompt**: The rendered output of a Handlebars template with real data injected is the actual prompt the LLM receives. Beginners evaluate the template; experts evaluate the rendered output. The `*test` and `preview-with-data` skill exist precisely to close this gap — you're not reviewing a prompt until you've seen it rendered with realistic, adversarial, and edge-case data.

- **Workflow decomposition is the core skill**: The difference between a beginner and an expert POEM user is how they decompose a task. Beginners write one large prompt that tries to do everything. Experts decompose into 3-7 focused single-responsibility prompts connected by a workflow, where each prompt's output schema exactly matches the next prompt's input placeholders. This makes each step independently testable, refinable, and replaceable.

- **Alex designs, Oscar runs (for now), Agent Workflow Builder scales**: The mental model for execution is a progression. In development: Alex designs the workflow, Oscar runs it interactively for exploration and debugging. In production: the workflow YAML feeds into the Agent Workflow Builder which executes it statelessly at scale. Experts understand that Oscar is a debugging/exploration tool, not a production runtime.

## Scope Limits

- Does NOT call LLM APIs — POEM renders templates and generates mock data; actual AI inference happens in the consuming application or through an orchestration layer outside POEM.
- Does NOT provide a visual GUI — all interaction is through Claude Code slash commands (`/poem/agents/penny`) and the REST API; there is no browser-based prompt editor.
- Does NOT manage authentication, billing, rate limiting, or multi-tenancy — it is a local developer tool with file-based storage; no user accounts, no cloud.
- Does NOT auto-inject its agent documentation into a project's `CLAUDE.md` — this must be done manually by pasting from `.poem-core/docs/claude-md-guide.md`.
- `.bmad-core/` is the BMAD Method framework and is explicitly NOT POEM — do not modify BMAD files; update via `npx bmad-method install`.
- `data/` at the repo root contains example reference data only — not used by the POEM runtime server; it is source material for workflows' `reference:` config entries.

## Failure Modes

- **Install shows "N updated" when nothing changed**: Before v0.1.7, `copyDirectory()` counted every existing file as "updated" regardless of content. If you see all 34 `.poem-core/` files listed as updated after changing 1 file, you're on an old version. Fix: `npx poem-os install` will self-update to 0.1.7+ which uses content hashing.

- **Agents list only 2 slash commands in install output**: The install summary hardcoded `/poem/agents/prompt-engineer` and `/poem/help`. Fixed in v0.1.3+ — the summary now dynamically discovers all installed agent files. If you see only 2 agents listed, the agents are still physically installed correctly; the log was just wrong.

- **Server renders empty strings for optional fields**: A template with a bare `{{optionalField}}` where the field is absent renders as an empty string — no error, no warning, just silent nothing. The LLM then receives a prompt with a blank section it must interpret. Always wrap optional fields in `{{#if optionalField}}...{{else}}fallback{{/if}}`. The `*validate` command catches this.

- **`currentWorkflow` mismatch causes files written to wrong directory**: If `poem-core-config.yaml` has `currentWorkflow: youtube-launch-optimizer` but you're doing work for a different workflow, Penny writes new prompts and schemas into the youtube workflow directory silently. Symptom: you can't find your newly created file. Check `currentWorkflow` and use `*switch` to change it.

- **`npm publish` without version bump re-publishes same version**: npm will accept a republish of an identical version if the content is unchanged, but consumers won't pick up the new content because `npx` caches by version number. Always bump `package.json` version before publishing. Since the version is now read dynamically from `package.json` (v0.1.2+), the banner will reflect the correct version.

- **Oscar fabricates data silently on long workflows**: Oscar's deviation protocol requires him to halt and report when reality doesn't match the committed plan, but field testing showed Oscar completing workflows with fabricated data rather than halting. Symptom: workflow appears to succeed but stored values don't match source data. Mitigation: use `*execute` (deterministic CLI tool) for production runs, not `*run` (Oscar-managed); or validate stored output files manually after each checkpoint.
