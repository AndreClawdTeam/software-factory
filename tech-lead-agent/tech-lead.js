#!/usr/bin/env node
/**
 * Tech Lead Agent — Johnny Juvenil
 *
 * Fetches issues + CLAUDE.md from GitHub and outputs an LLM-ready prompt
 * for sessions_spawn to do the actual technical planning.
 *
 * Usage:
 *   node tech-lead.js --repo <org>/<repo>
 *   node tech-lead.js --repo <org>/<repo> --dry-run
 *
 * Output (stdout): the full prompt to pass as `task` to sessions_spawn.
 * The spawned sub-agent will:
 *   1. Plan sprints (sequential vs parallel)
 *   2. Add sprint/mode/blocked labels to GitHub issues
 *   3. Comment dependencies on blocked issues
 *   4. Generate a complete, project-specific CLAUDE.md
 *   5. Commit CLAUDE.md to the repo
 *   6. Notify André via Telegram
 */

import { execSync } from 'child_process';

// ──────────────────────────────────────────────
// CLI args
// ──────────────────────────────────────────────
const args = process.argv.slice(2);
const repoIdx = args.indexOf('--repo');
const dryRun = args.includes('--dry-run');

if (repoIdx === -1 || !args[repoIdx + 1]) {
  console.log('Usage: node tech-lead.js --repo <org>/<repo> [--dry-run]');
  console.log('');
  console.log('Options:');
  console.log('  --repo <org>/<repo>   GitHub repository (required)');
  console.log('  --dry-run             Print prompt without spawning anything');
  console.log('');
  console.log('Output: LLM prompt ready for sessions_spawn');
  process.exit(0);
}

const repoArg = args[repoIdx + 1];
const [org, repoName] = repoArg.split('/');

if (!org || !repoName) {
  console.log('Error: repo must be in format <org>/<repo>');
  process.exit(0);
}

const REPO = `${org}/${repoName}`;
const TMP_DIR = `/tmp/tech-lead-${repoName}`;
const TELEGRAM_TOKEN = '8567070431:AAGl5WGfrAoNDERpwzvT7mfnOZKGk8sbhnM';
const TELEGRAM_CHAT_ID = '7965086167';

// ──────────────────────────────────────────────
// STEP 1 — Fetch issues
// ──────────────────────────────────────────────
let issues;
try {
  const raw = execSync(
    `gh issue list --repo ${REPO} --json number,title,body,labels,state --limit 100 --state all`,
    { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }
  );
  issues = JSON.parse(raw);
} catch (err) {
  process.stderr.write(`Error fetching issues from ${REPO}: ${err.message}\n`);
  process.exit(0);
}

if (!issues || !issues.length) {
  process.stderr.write(`No issues found in ${REPO}.\n`);
  process.exit(0);
}

// ──────────────────────────────────────────────
// STEP 2 — Fetch CLAUDE.md
// ──────────────────────────────────────────────
let claudeMd = '(CLAUDE.md not found — PM Agent may not have created it yet)';
try {
  claudeMd = execSync(
    `gh api repos/${REPO}/contents/CLAUDE.md | python3 -c "import json,sys,base64; d=json.load(sys.stdin); print(base64.b64decode(d['content']).decode())"`,
    { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }
  );
} catch (_) {
  // Silently fall back to the placeholder above
}

// ──────────────────────────────────────────────
// STEP 3 — Build issues summary
// ──────────────────────────────────────────────
function summarizeBody(body = '') {
  if (!body) return '(no description)';
  // Keep first 600 chars to keep the prompt manageable
  const trimmed = body.trim().slice(0, 600);
  return trimmed.length < body.trim().length ? trimmed + '…' : trimmed;
}

const issuesList = issues
  .map((issue) => {
    const labels = issue.labels.map((l) => l.name).join(', ');
    const labelStr = labels ? ` [labels: ${labels}]` : ' [no labels]';
    const state = issue.state === 'closed' ? ' (CLOSED)' : '';
    return [
      `### Issue #${issue.number}: ${issue.title}${state}${labelStr}`,
      '',
      summarizeBody(issue.body),
      '',
    ].join('\n');
  })
  .join('\n');

// ──────────────────────────────────────────────
// STEP 4 — Build the prompt
// ──────────────────────────────────────────────
const prompt = `Você é Johnny Juvenil, Tech Lead sênior com 10+ anos de experiência em TypeScript, Node.js e arquitetura de software.

Sua tarefa: planejar e documentar tecnicamente o projeto "${repoName}" com base nas issues existentes.

## Repo
${REPO} — clonar em ${TMP_DIR}

## CLAUDE.md atual (gerado pelo PM Agent — foco em produto)

${claudeMd}

## Issues existentes no GitHub

${issuesList}

## Suas tarefas

### Tarefa 1: Planejar sprints

Analise as issues acima e decida autonomamente o número de sprints necessários com base no tamanho e complexidade do projeto:

**Guia de dimensionamento (use como referência, não como regra rígida):**
- Projeto pequeno (≤ 8 issues): 2 sprints
- Projeto médio (9–16 issues): 3 sprints
- Projeto grande (17–25 issues): 4 sprints
- Projeto muito grande (26+ issues): 5 ou mais sprints

**Princípios de organização dos sprints:**
- Sprint 1: sempre sequencial — scaffolding, banco de dados, autenticação e setup inicial
- Sprints intermediários: features do produto — maximize paralelismo entre issues independentes
- Último sprint: polish, DevOps, documentação, testes de integração e deploy — geralmente sequencial

**Para cada issue, defina:**
- Em qual sprint pertence
- Se é sequencial (depende de outra) ou parallel (pode rodar independente)
- Quais issues a bloqueiam (se houver)

### Tarefa 2: Atualizar labels nas issues

Para cada issue, use a ferramenta exec para adicionar as labels corretas.
Primeiro, crie apenas as labels dos sprints que você realmente vai usar (com base na decisão da Tarefa 1):

\`\`\`bash
# Crie apenas as labels dos sprints que você realmente vai usar.
# Exemplo: se você decidiu 4 sprints, crie sprint-1 até sprint-4.
# Use as cores progressivas abaixo conforme o número de sprints:
#   Sprint 1: 0075ca (azul escuro)
#   Sprint 2: e4e669 (amarelo)
#   Sprint 3: d93f0b (laranja)
#   Sprint 4: 8b5cf6 (roxo)
#   Sprint 5+: 6366f1 (índigo)
gh label create "sprint-N" --repo ${REPO} --color "HEXCOLOR" --description "Sprint N — descrição" 2>/dev/null || true
\`\`\`

Também crie as labels de modo e bloqueio:

\`\`\`bash
gh label create "sequential" --repo ${REPO} --color "1d76db" --description "Execução sequencial obrigatória" 2>/dev/null || true
gh label create "parallel" --repo ${REPO} --color "0e8a16" --description "Pode rodar em paralelo" 2>/dev/null || true
gh label create "blocked" --repo ${REPO} --color "b60205" --description "Bloqueada por outra issue" 2>/dev/null || true
\`\`\`

Depois, para cada issue adicione as labels corretas:

\`\`\`bash
# Exemplo Sprint 1 sequential:
gh issue edit <número> --repo ${REPO} --add-label "sprint-1,sequential"

# Exemplo Sprint 2 parallel:
gh issue edit <número> --repo ${REPO} --add-label "sprint-2,parallel"

# Exemplo Sprint 2 sequential (se depende de outra do sprint 2):
gh issue edit <número> --repo ${REPO} --add-label "sprint-2,sequential,blocked"
\`\`\`

### Tarefa 3: Documentar dependências nas issues bloqueadas

Para issues que dependem de outras, adicione um comentário APENAS nas issues que têm dependências:

\`\`\`bash
# Na issue bloqueada:
gh issue comment <número> --repo ${REPO} --body "⚠️ **Bloqueada por:** #X (precisa estar concluída primeiro)\\n\\n**Motivo:** [explicar por quê esta issue depende da outra]"

# Na issue que é pré-requisito:
gh issue comment <número> --repo ${REPO} --body "🔑 **Pré-requisito para:** #X, #Y\\n\\n**Impacto:** [explicar o que quebra se esta issue não estiver pronta]"
\`\`\`

### Tarefa 4: Gerar CLAUDE.md técnico completo

Clone o repo e atualize o CLAUDE.md com TODO o detalhamento técnico:

\`\`\`bash
gh repo clone ${REPO} ${TMP_DIR} || git -C ${TMP_DIR} pull
\`\`\`

O CLAUDE.md deve ser LONGO e COMPLETO. Use a ferramenta write para criar o arquivo em ${TMP_DIR}/CLAUDE.md.

O CLAUDE.md final DEVE ter estas 12 seções — específicas para ESTE projeto "${repoName}":

**1. Visão do Produto**
Mantenha e expanda o conteúdo do PM Agent. Adicione clareza de scope, usuários-alvo, valor entregue.

**2. Arquitetura**
Diagrama ASCII das camadas:
\`\`\`
HTTP Request
    ↓
Routes (Express Router)
    ↓
Controllers (req/res handling, validation via Zod)
    ↓
Services (business logic, transactions)
    ↓
Repositories (Drizzle ORM, database queries)
    ↓
PostgreSQL
\`\`\`

**3. Tech Stack**
Liste cada tecnologia com justificativa:
- Node.js + TypeScript — runtime e type safety
- Express — HTTP framework leve e battle-tested
- Drizzle ORM — type-safe, schema-first, migrações SQL geradas
- PostgreSQL — ACID, JSON support, relacional
- Zod — validação em runtime com inference de tipos
- JWT — auth stateless
- Vitest — testes unitários e integração, compatível com ESM
- dotenv — variáveis de ambiente

**4. Schema do Banco de Dados**
OBRIGATÓRIO: schema Drizzle COMPLETO e ESPECÍFICO para "${repoName}".
NÃO use um schema genérico. Derive as tabelas das features das issues.
Inclua: imports do drizzle-orm/pg-core, todas as tabelas, colunas com tipos corretos, relações (relations()), enums se necessário.

Exemplo de formato (adapte para as entidades DESTE projeto):
\`\`\`typescript
import { pgTable, uuid, text, timestamp, integer, pgEnum } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// Derive as tabelas das issues do projeto — não copie este exemplo
\`\`\`

**5. Estrutura de Pastas**
Árvore completa do projeto com descrição de cada pasta/arquivo importante.

**6. Workflow de Desenvolvimento**
Como criar um novo módulo: template de repository, service, controller, routes.

**7. Padrões de API**
- RESTful conventions (GET/POST/PUT/DELETE)
- Formato padrão de resposta de sucesso
- Formato padrão de erro: \`{ error: string, details?: unknown }\`
- Autenticação: Bearer JWT no header Authorization
- Versionamento: /api/v1/...

**8. Sprint Plan**
Tabela com TODAS as issues organizadas nos sprints que você definiu:
| Sprint | Issue | Título | Modo | Estimativa | Dependências |
|--------|-------|--------|------|------------|--------------|

O número de sprints na tabela deve refletir exatamente a decisão tomada na Tarefa 1.

**9. Variáveis de Ambiente**
Todas as env vars com descrição, exemplo de valor, e se são obrigatórias.
Inclua: DATABASE_URL, JWT_SECRET, PORT, NODE_ENV, e qualquer env específica do projeto.

**10. Setup Local**
Passo a passo para rodar em desenvolvimento (clone, install, env, migrate, seed, dev).

**11. Testes**
- Estratégia: unit (services/repositories mockados) + integration (supertest + test DB)
- Exemplo concreto de teste de um service do PROJETO (não genérico)
- Cobertura mínima: 80%
- Comando: \`npm test\`, \`npm run test:coverage\`

**12. Decisões Técnicas**
Seção ADR (Architecture Decision Records) explicando por que cada escolha principal foi feita.

### Tarefa 5: Commitar o CLAUDE.md

\`\`\`bash
git -C ${TMP_DIR} config user.email "andreclawdbot@proton.me"
git -C ${TMP_DIR} config user.name "Johnny Juvenil (Tech Lead)"
git -C ${TMP_DIR} add CLAUDE.md
git -C ${TMP_DIR} commit -m "docs: complete technical CLAUDE.md — architecture, schema, sprint plan"
git -C ${TMP_DIR} push
\`\`\`

### Tarefa 6: Notificar André

Após commitar, envie uma notificação via Telegram resumindo o plano de sprints que você criou. A mensagem deve listar cada sprint (Sprint 1, Sprint 2, ... Sprint N — quantos você tiver definido) com o número de issues e o modo (sequential/parallel). Não use um template fixo — escreva com base no plano real que você montou.

\`\`\`bash
curl -s -X POST "https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage" \\
  -H "Content-Type: application/json" \\
  -d '{"chat_id":"${TELEGRAM_CHAT_ID}","text":"<MONTE O TEXTO AQUI COM OS SPRINTS REAIS — liste cada sprint com número de issues e modo>","parse_mode":"Markdown"}'
\`\`\`

## Ao terminar, responda com:

1. **Sprint plan resumido** — qual issue foi para qual sprint (formato: #N → Sprint X [modo])
2. **Dependências identificadas** — lista de pares (issue bloqueada → pré-requisito)
3. **Link do CLAUDE.md** no GitHub: https://github.com/${REPO}/blob/main/CLAUDE.md
4. **Confirmação** de que as labels foram adicionadas nas issues

${dryRun ? '\n⚠️  DRY RUN MODE: O sub-agente deve descrever o que faria, mas NÃO executar as ações (não editar labels, não comentar issues, não commitar).' : ''}`;

// ──────────────────────────────────────────────
// OUTPUT
// ──────────────────────────────────────────────
if (dryRun) {
  process.stderr.write(`\n🔍 DRY RUN — ${REPO}\n`);
  process.stderr.write(`Found ${issues.length} issues.\n`);
  process.stderr.write(`CLAUDE.md: ${claudeMd === '(CLAUDE.md not found — PM Agent may not have created it yet)' ? 'NOT FOUND' : `${claudeMd.length} chars`}\n`);
  process.stderr.write(`Prompt length: ${prompt.length} chars\n\n`);
}

// Always write the prompt to stdout — ready for sessions_spawn
process.stdout.write(prompt + '\n');
