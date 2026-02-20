# 🏭 Software Factory — Agentes Autônomos

Pipeline de agentes para criação autônoma de produtos de software.

## Agentes

### PM Agent
Cria repositório GitHub, pesquisa mercado, gera issues específicas do produto e escreve CLAUDE.md.

**Como usar:**
```bash
# 1. Criar repo e estrutura
node pm-agent/pm-agent.js --brief "<descrição>" --name "<repo-name>" --create-repo

# 2. Gerar prompt pro sub-agent LLM
PROMPT=$(node pm-agent/pm-agent.js --build-prompt --brief "<descrição>" --repo AndreClawdTeam/<repo-name>)
# Então: sessions_spawn(task=PROMPT)
```

### Tech Lead Agent
Lê issues + CLAUDE.md do repo, planeja sprints, atualiza labels e gera CLAUDE.md técnico completo.

**Como usar:**
```bash
PROMPT=$(node tech-lead-agent/tech-lead.js --repo AndreClawdTeam/<repo-name>)
# Então: sessions_spawn(task=PROMPT)
```

## Pipeline

```
PM Agent → Tech Lead Agent → (implementação manual/futura)
```

## Stack padrão
Node.js + TypeScript + Express + Drizzle + PostgreSQL
