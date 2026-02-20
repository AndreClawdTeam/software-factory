# PM Agent 🧠

The **Product Manager agent** is the first stage of the software factory pipeline. It turns a brief into a structured GitHub project — researched by an LLM, planned with domain-specific issues, and ready for the Tech Lead Agent.

---

## Architecture: Coordinator + LLM Sub-Agent

The PM Agent follows a **two-script architecture**:

```
pm-agent.js (coordinator)          Claude sub-agent (sessions_spawn)
─────────────────────────          ──────────────────────────────────
Create GitHub repo          →      Research domain (web_search)
Add @atreib as admin        →      Generate 8-12 specific issues (gh CLI)
Create labels               →      Write CLAUDE.md (product-focused)
Emit LLM prompt             →      Commit CLAUDE.md to repo
                                   Notify André via Telegram
```

**`pm-agent.js` never talks to an LLM.** It's pure infrastructure. The intelligence lives in the sub-agent.

---

## What the Sub-Agent Does

When spawned with the prompt from `--build-prompt`, the Claude sub-agent:

1. **Researches** the domain using `web_search` (competitors, features, market requirements)
2. **Generates** 8-12 GitHub issues that are *specific* to this product — not generic templates
3. **Writes** a product-focused `CLAUDE.md` (vision, personas, features, non-goals, competitors)
4. **Commits** `CLAUDE.md` to the repo
5. **Notifies** André via Telegram

---

## How to Run

### Step 1 — Create the repo (infra)

```bash
node /home/clawdbot/.openclaw/workspace/agents/pm-agent/pm-agent.js \
  --brief "SaaS para gestão de contratos freelance" \
  --name contrato-hub \
  --create-repo
```

Output (stdout): JSON with repo details
```json
{
  "repo": "AndreClawdTeam/contrato-hub",
  "repoUrl": "https://github.com/AndreClawdTeam/contrato-hub",
  "org": "AndreClawdTeam",
  "name": "contrato-hub",
  "brief": "SaaS para gestão de contratos freelance"
}
```

Progress logs go to stderr.

### Step 2 — Build the LLM prompt

```bash
PROMPT=$(node /home/clawdbot/.openclaw/workspace/agents/pm-agent/pm-agent.js \
  --build-prompt \
  --brief "SaaS para gestão de contratos freelance" \
  --repo AndreClawdTeam/contrato-hub)
```

### Step 3 — Spawn the sub-agent

Use `sessions_spawn` (via tool, not CLI) with `task = PROMPT`.

The sub-agent is fully autonomous — it will do all 5 steps and report back when done.

---

## Labels Created

The coordinator creates these labels in every new repo:

| Label       | Color    | Purpose                      |
|-------------|----------|------------------------------|
| sprint-1    | `0075ca` | Issues for sprint 1          |
| sprint-2    | `e4e669` | Issues for sprint 2          |
| sprint-3    | `d93f0b` | Issues for sprint 3          |
| parallel    | `bfd4f2` | Can run in parallel          |
| sequential  | `c5def5` | Must run in sequence         |
| blocked     | `d73a4a` | Blocked by another issue     |
| setup       | `eeeeee` | Project bootstrapping        |
| feature     | `a2eeef` | Product feature              |
| database    | `0052cc` | Schema / migrations          |
| auth        | `e99695` | Authentication / authz       |
| devops      | `f9d0c4` | CI/CD, infra, deploy         |
| docs        | `0075ca` | Documentation                |
| enhancement | `84b6eb` | Improvement to existing code |

Sprint labels are assigned by the **Tech Lead Agent**, not the PM Agent.

---

## What the Sub-Agent Generates

### Issues (8-12, product-specific)

Each issue has:
- **Title:** `[CATEGORY] Specific description for THIS product`
- **Body:**
  - `## Descrição` — what this delivers
  - `## Contexto de mercado` — what competitors do
  - `## Tarefas` — detailed checklist
  - `## Critérios de aceite` — done-when criteria

Categories: `[SETUP]`, `[FEATURE]`, `[DATABASE]`, `[AUTH]`, `[DEVOPS]`, `[DOCS]`

### CLAUDE.md (product-focused)

The initial `CLAUDE.md` contains **product vision only** — no tech stack, no schema, no architecture. That's the Tech Lead's job.

Contents:
- Product vision (1-2 paragraphs)
- Target audience
- Problem being solved
- Core features (research-backed)
- Non-goals (explicit out-of-scope)
- Competitors and differentiators
- Domain glossary

---

## Legacy Script

The original template-based script still exists as `create-project.js`. It works fine for simple cases where you want the 6 generic issues without LLM research. It is **not** deleted.

---

## Files

```
agents/pm-agent/
├── README.md             ← this file
├── SOUL.md               ← PM agent persona + operating rules
├── pm-agent.js           ← NEW coordinator script (LLM architecture)
└── create-project.js     ← legacy template-based script (kept for reference)
```

---

## Pipeline Position

```
PM Agent → Tech Lead Agent → Dev Agent → QA Agent → DevOps Agent → Docs Agent
   ↑
   You are here
```

After the PM Agent finishes, the next step is:
```bash
node /home/clawdbot/.openclaw/workspace/agents/tech-lead-agent/tech-lead.js \
  --repo AndreClawdTeam/<repo-name>
```

---

## Notes

- Repos are always **private** by default
- `@atreib` is always added as admin
- The script uses `gh` CLI (authenticated as `andreclawdbot`)
- Telegram notifications go to André's chat (7965086167)
- The coordinator outputs JSON to **stdout**, progress to **stderr** (composable with `$()`)
