# POEM Agents - Claude Code Documentation

This guide provides ready-to-use documentation for POEM agents that you can copy into your project's `CLAUDE.md` file. Adding this section helps Claude Code understand which POEM agents are available and when to use them.

## Why Add This to CLAUDE.md?

When you install POEM in your project (`npx poem-os install`), the slash commands work (`/poem/agents/alex`, etc.), but Claude Code has no context about what these agents do. By adding this documentation to your `CLAUDE.md`, Claude can:

- Suggest the right agent for your current task
- Explain what each agent does when you ask
- Guide you through agent workflows
- Provide better context-aware assistance

## Copy-Paste Ready Section

Copy the section below into your project's `CLAUDE.md`:

---

## POEM Agents

POEM provides two primary agents for day-to-day work, plus three specialist agents for specific contexts.

| Agent | Role | Use When |
|-------|------|----------|
| **alex** 🏗️ | Workflow Architect | Designing or refining a workflow YAML |
| **penny** ✍️ | Prompt Engineer | Creating, refining, testing, or validating prompts |
| **oscar** ⚙️ | Workflow Orchestrator | Short interactive workflow runs with human checkpoints |
| **victor** | POEM Internal QA | Working inside the POEM repo itself (post-story validation) |
| **felix** | Dev Bug Reporter | Reporting POEM bugs back to central POEM from a client project |

**Access**: `/poem/agents/{agent-name}`

### Alex 🏗️ (Workflow Architect) — Primary

**Command**: `/poem/agents/alex`

**Role**: Workflow Architect & Orchestration Designer

**When to use**:
- Designing a new multi-step workflow from scratch
- Analyzing existing prompts to detect natural workflow patterns
- Generating workflow YAML with proper I/O contracts and checkpoints
- Refining or improving an existing workflow definition

**Key Commands**:
- `*design` - Interview-based workflow creation (conversational, goal-first)
- `*analyze` - Scan existing prompts and suggest workflow structure
- `*generate` - Convert requirements to workflow YAML + companion usage guide
- `*validate` - Check I/O compatibility and schema consistency between steps
- `*refine` - Iteratively improve an existing workflow definition

**Output**: A workflow YAML file and a companion `{workflow-name}.usage.md` guide that documents testing modes, sample data, and invocation patterns.

---

### Penny ✍️ (Prompt Engineer) — Primary

**Command**: `/poem/agents/penny`

**Role**: Expert Prompt Engineer & Template Architect

**When to use**:
- Creating new AI prompts with Handlebars templates
- Refining existing prompts iteratively
- Testing prompts with mock or real data
- Validating prompt structure and quality
- Generating JSON schemas for prompts

**Key Commands**:
- `*new` - Create a new prompt with schema. Guides you through purpose, template creation, schema generation, and mock data testing
- `*refine` - Iteratively improve an existing prompt. Loads current template, renders with test data, guides improvements, re-validates
- `*test` - Test a prompt with mock or provided data. Reports missing fields and warnings
- `*validate` - Validate prompt structure. Checks Handlebars syntax, placeholder-schema alignment, required helpers

**How Penny works**: Penny's intelligence lives in her workflow files (`new-prompt.yaml`, `refine-prompt.yaml`, etc.) and knowledge base (`poem-principles.md`, `prompt-best-practices.md`). She loads these at runtime — the agent file is intentionally a thin persona wrapper.

---

### Oscar ⚙️ (Workflow Orchestrator) — Situational

**Command**: `/poem/agents/oscar`

**Role**: Workflow Orchestrator & Runtime Manager

**When Oscar is useful**:
- Short, interactive, human-in-the-loop workflow runs in a single session
- Workflows where you want checkpoint decisions, pause/resume, and deviation reporting
- Exploratory runs where you want preflight planning before committing to execution

**When Oscar is NOT the right tool**:
- Distributed or stateless execution — Oscar accumulates full context across all steps, which makes him impractical for workflows that should work without knowledge of previous steps
- Production/automated runs — use the Agent Workflow Builder instead, which is designed for stateless, step-independent execution

**Key Commands**:
- `*run` - Full execution: preflight → validate → commit → execute → summary
- `*preflight` - Build execution plan without running anything
- `*validate-plan` - Cross-check plan against schemas (GREEN/YELLOW/RED verdict)
- `*execute` - Deterministic CLI execution via `poem-executor` tool (run from a standalone terminal, not Claude Code's Bash)
- `*resume` - Continue from a paused checkpoint
- `*status` - Show execution progress from stored data

---

### Victor — Internal POEM Tool

**Command**: `/poem/agents/victor`

**When to use**: Only when working inside the POEM repository itself, after completing a BMAD story. Victor validates story implementations against the B72 YouTube workflow and tracks cumulative automation progress.

**Not useful in client projects.** Victor is a POEM development tool, not a general-purpose agent.

**Key Commands**: `*validate`, `*regression`, `*progress-report`, `*capability-explorer`

---

### Felix — Dev Bug Reporter

**Command**: `/poem/agents/felix`

**When to use**: When you're testing POEM in a client or external project and hit a bug or blocker you want to report back to the central POEM inbox for triage.

**Not useful for regular project work.** Felix is a cross-project issue submission tool for POEM developers.

**Key Commands**: `*log-blocker`, `*log-session`, `*log-status`

---

## Quick Decision Guide

```
Need to build or refine a prompt?        → Penny ✍️
Need to design or refine a workflow?     → Alex 🏗️
Need to run a workflow interactively?    → Oscar ⚙️ (short runs only)
Need scalable/automated execution?       → Agent Workflow Builder (not POEM agents)
Working inside the POEM repo post-story? → Victor
Reporting a POEM bug from a client site? → Felix
```
