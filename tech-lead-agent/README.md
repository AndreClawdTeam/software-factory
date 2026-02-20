# Tech Lead Agent — Johnny Juvenil

Second agent in the software factory pipeline. Runs after the PM Agent creates the repo and issues, and before the Dev Agent starts coding.

## Architecture: Coordinator + Sub-Agent

The Tech Lead Agent uses a **coordinator + LLM sub-agent** model:

```
tech-lead.js (coordinator)
    ↓ fetches issues + CLAUDE.md from GitHub
    ↓ builds a complete, data-rich prompt
    ↓ outputs prompt to stdout
sessions_spawn(task=PROMPT) — Claude sub-agent
    ↓ analyzes issues with intelligence
    ↓ plans sprints (dependencies, parallelism)
    ↓ updates GitHub issue labels
    ↓ comments dependencies on blocked issues
    ↓ generates project-specific CLAUDE.md
    ↓ commits to repo
    ↓ notifies André via Telegram
```

This design means the actual sprint planning and CLAUDE.md generation use real AI reasoning over real issue data — not hardcoded templates.

## Factory Pipeline Position

```
PM Agent → Tech Lead Agent → Dev Agent → QA Agent → DevOps Agent → Docs Agent
             (you are here)
```

## When to Invoke

- After the PM Agent has created the repo with open issues (and committed the initial CLAUDE.md)
- Before any developer (human or AI) writes a single line of code
- Whenever a repo needs sprint planning and technical architecture

## How to Invoke

```bash
# Step 1: Build the prompt (fetches live data from GitHub)
PROMPT=$(node /home/clawdbot/.openclaw/workspace/agents/tech-lead-agent/tech-lead.js \
  --repo AndreClawdTeam/<repo-name>)

# Step 2: Spawn sub-agent with the prompt
# sessions_spawn(task=PROMPT)
```

### Dry Run (no changes)

```bash
node /home/clawdbot/.openclaw/workspace/agents/tech-lead-agent/tech-lead.js \
  --repo AndreClawdTeam/<repo-name> --dry-run
```

Prints what the prompt looks like and metadata (issue count, CLAUDE.md size) without making any changes.

## What the Coordinator Does (`tech-lead.js`)

1. **Fetches all issues** (open + closed) via `gh issue list --state all --json number,title,body,labels,state`
2. **Fetches CLAUDE.md** via GitHub API + base64 decode
3. **Summarizes issue bodies** (first 600 chars each) to keep prompt size manageable
4. **Builds the full prompt** with all context + 6 specific tasks for the sub-agent
5. **Outputs the prompt** to stdout (pipe-safe, no process.exit(1))

## What the Sub-Agent Does (via sessions_spawn)

### Task 1: Plan Sprints
Analyzes issue dependencies and groups them:
- **Sprint 1** — always sequential: setup/scaffolding, database schema, auth
- **Sprint 2** — parallel when possible: independent feature modules
- **Sprint 3** — sequential: devops, docs, finalization

### Task 2: Update GitHub Issue Labels
Creates sprint labels if missing, then applies to each issue:
- `sprint-1`, `sprint-2`, `sprint-3` — which sprint
- `sequential` — must run in order within the sprint
- `parallel` — can run simultaneously with other sprint-2 issues
- `blocked` — depends on another unfinished issue

### Task 3: Comment Dependencies
On blocked issues:
> ⚠️ **Bloqueada por:** #X (precisa estar concluída primeiro)
> **Motivo:** [explanation]

On prerequisite issues:
> 🔑 **Pré-requisito para:** #X, #Y
> **Impacto:** [explanation]

### Task 4: Generate Complete CLAUDE.md
12-section technical bible, **specific to this project** (not a template):

| # | Section | Contents |
|---|---------|----------|
| 1 | Visão do Produto | PM Agent content expanded with scope, personas |
| 2 | Arquitetura | ASCII layer diagram (Routes→Controllers→Services→Repositories→PostgreSQL) |
| 3 | Tech Stack | Each technology with justification |
| 4 | Schema do Banco de Dados | **Complete Drizzle schema derived from project features** |
| 5 | Estrutura de Pastas | Full directory tree with descriptions |
| 6 | Workflow de Desenvolvimento | New module template (repo/service/controller/routes) |
| 7 | Padrões de API | RESTful, error format, JWT auth |
| 8 | Sprint Plan | Table: issue → sprint, mode, estimate, deps |
| 9 | Variáveis de Ambiente | All env vars with descriptions + examples |
| 10 | Setup Local | Clone → install → env → migrate → seed → dev |
| 11 | Testes | Strategy, example test, 80% coverage minimum |
| 12 | Decisões Técnicas | ADR for major architectural choices |

**Critical:** The Drizzle schema (section 4) is derived from the actual project features — not copied from a generic template.

### Task 5: Commit CLAUDE.md
```bash
gh repo clone <org>/<repo> /tmp/tech-lead-<repo> || git -C /tmp/tech-lead-<repo> pull
git -C /tmp/tech-lead-<repo> config user.email "andreclawdbot@proton.me"
git -C /tmp/tech-lead-<repo> config user.name "Johnny Juvenil (Tech Lead)"
git -C /tmp/tech-lead-<repo> add CLAUDE.md
git -C /tmp/tech-lead-<repo> commit -m "docs: complete technical CLAUDE.md — architecture, schema, sprint plan"
git -C /tmp/tech-lead-<repo> push
```

### Task 6: Notify André
Telegram notification with:
- Sprint summary (N issues per sprint)
- Direct link to CLAUDE.md on GitHub
- "Próximo: Dev Agent!" CTA

## Source of Truth

| Source | Contains |
|--------|----------|
| **GitHub Issues** | Tasks, sprints, priorities, dependencies (labels + comments) |
| **CLAUDE.md** | Product vision + complete technical architecture |

## Sub-Agent Final Response

The spawned sub-agent responds with:
1. Sprint plan summary — `#N → Sprint X [sequential/parallel]` for each issue
2. Dependencies identified — list of blocked → prerequisite pairs
3. Link to CLAUDE.md on GitHub
4. Confirmation that labels were added

## Requirements

- `gh` CLI installed and authenticated
- Python 3 (for base64 decoding CLAUDE.md)
- Node.js 18+
- Access to the target GitHub repository
- `write` and `exec` tools available (sub-agent needs them)

## Persona

This agent runs as **Johnny Juvenil** — a senior software engineer with 10+ years of experience. See `SOUL.md` for the full persona.

## Previous vs New Architecture

| | Old | New |
|---|-----|-----|
| Sprint planning | Hardcoded keyword heuristics | LLM reasoning over real issue data |
| CLAUDE.md | 700-line generic template | Project-specific, derived from actual features |
| Schema | Generic placeholder | Drizzle schema specific to project entities |
| Labels | None | sprint-1/2/3, sequential, parallel, blocked |
| Dependencies | None | Comments on blocked + prerequisite issues |
| Execution | Single script does everything | Coordinator outputs prompt → sub-agent acts |
