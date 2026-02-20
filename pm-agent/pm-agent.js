#!/usr/bin/env node
/**
 * PM Agent — Coordinator Script (new architecture)
 *
 * This script is a PURE COORDINATOR. It handles all GitHub infra setup
 * (repo creation, labels, admin) and emits a ready-to-use prompt for the
 * LLM sub-agent (sessions_spawn) that does the intelligent work.
 *
 * Usage:
 *
 *   # Mode 1: Create repo + labels + add admin
 *   node pm-agent.js --brief "descrição" [--name slug] [--org Org] --create-repo
 *   → Outputs JSON: { repo, repoUrl, org, brief }
 *
 *   # Mode 2: Build the LLM prompt for sessions_spawn
 *   node pm-agent.js --build-prompt --brief "descrição" --repo org/name
 *   → Outputs the complete sub-agent prompt (plain text, ready to paste into sessions_spawn)
 *
 *   # Help
 *   node pm-agent.js --help
 */

import { execSync, spawnSync } from 'child_process';

// ─── Config ───────────────────────────────────────────────────────────────────

const DEFAULT_ORG   = 'AndreClawdTeam';
const DEFAULT_ADMIN = 'atreib';

const LABELS = [
  { name: 'sprint-1',    color: '0075ca' },
  { name: 'sprint-2',    color: 'e4e669' },
  { name: 'sprint-3',    color: 'd93f0b' },
  { name: 'parallel',    color: 'bfd4f2' },
  { name: 'sequential',  color: 'c5def5' },
  { name: 'blocked',     color: 'd73a4a' },
  { name: 'setup',       color: 'eeeeee' },
  { name: 'feature',     color: 'a2eeef' },
  { name: 'database',    color: '0052cc' },
  { name: 'auth',        color: 'e99695' },
  { name: 'devops',      color: 'f9d0c4' },
  { name: 'docs',        color: '0075ca' },
  { name: 'enhancement', color: '84b6eb' },
];

// ─── Arg parsing ──────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      const next = argv[i + 1];
      const val = next && !next.startsWith('--') ? (i++, next) : true;
      args[key] = val;
    }
  }
  return args;
}

// ─── Shell helpers ────────────────────────────────────────────────────────────

function run(cmd, { silent = false } = {}) {
  if (!silent) console.error(`$ ${cmd}`);
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  } catch (err) {
    console.error(`Error: ${cmd}`);
    console.error(err.stderr || err.message);
    throw err;
  }
}

function gh(args, opts = {}) {
  return run(`gh ${args}`, opts);
}

// ─── Slug generator ───────────────────────────────────────────────────────────

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 50);
}

// ─── Keyword extractor (for search hints in the prompt) ───────────────────────

function extractKeywords(brief) {
  const stopWords = new Set([
    'a', 'an', 'the', 'and', 'or', 'for', 'of', 'to', 'in', 'on', 'with',
    'that', 'is', 'are', 'was', 'be', 'as', 'at', 'by', 'from', 'um', 'uma',
    'de', 'do', 'da', 'dos', 'das', 'para', 'com', 'que', 'em', 'no', 'na',
    'os', 'as', 'se', 'por', 'mas', 'mais', 'ou', 'e',
  ]);
  const words = brief
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 3 && !stopWords.has(w));

  // Deduplicate while preserving order
  return [...new Set(words)].slice(0, 5).join(' ');
}

// ─── Mode 1: --create-repo ────────────────────────────────────────────────────

function createRepo(args) {
  const brief = args.brief || 'New project';
  const org   = args.org || DEFAULT_ORG;
  const name  = args.name || slugify(brief);

  console.error(`\n🚀 PM Agent — Creating repo: ${org}/${name}`);

  // 1. Create repo
  console.error('\n[1/3] Creating GitHub repo...');
  try {
    gh(`repo create ${org}/${name} --private --description "${brief.replace(/"/g, '\\"')}"`);
    console.error(`✓ Repo created: https://github.com/${org}/${name}`);
  } catch (err) {
    if ((err.stderr || err.message || '').includes('already exists')) {
      console.error('⚠ Repo already exists, continuing...');
    } else {
      throw err;
    }
  }

  // 2. Add admin
  console.error(`\n[2/3] Adding @${DEFAULT_ADMIN} as admin...`);
  try {
    gh(`api -X PUT /repos/${org}/${name}/collaborators/${DEFAULT_ADMIN} -f permission=admin`, { silent: true });
    console.error(`✓ @${DEFAULT_ADMIN} added as admin`);
  } catch (err) {
    console.error(`⚠ Could not add ${DEFAULT_ADMIN} (may already be org member): ${err.message}`);
  }

  // 3. Create labels
  console.error('\n[3/3] Creating labels...');
  for (const label of LABELS) {
    try {
      gh(`label create "${label.name}" --repo ${org}/${name} --color "${label.color}" --force`, { silent: true });
      console.error(`  ✓ label: ${label.name}`);
    } catch (err) {
      console.error(`  ⚠ label ${label.name}: ${err.message}`);
    }
  }

  const result = {
    repo: `${org}/${name}`,
    repoUrl: `https://github.com/${org}/${name}`,
    org,
    name,
    brief,
  };

  console.error('\n✅ Repo ready!\n');

  // Output JSON to stdout (coordinator result)
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}

// ─── Mode 2: --build-prompt ───────────────────────────────────────────────────

function buildPrompt(args) {
  if (!args.brief) {
    console.error('Error: --brief is required for --build-prompt');
    process.exit(1);
  }
  if (!args.repo) {
    console.error('Error: --repo (org/name) is required for --build-prompt');
    process.exit(1);
  }

  const brief    = args.brief;
  const repo     = args.repo;               // "org/name"
  const [org, name] = repo.split('/');
  const repoUrl  = `https://github.com/${repo}`;
  const keywords = extractKeywords(brief);

  const prompt = `Você é um PM sênior especialista em produtos digitais.

Sua tarefa: criar o planejamento inicial completo do projeto "${name}" no GitHub.

## Contexto
Repo: ${repo} (já criado no GitHub, com labels já configuradas)
Brief: ${brief}
URL: ${repoUrl}

## Passo 1: Pesquisa de mercado (OBRIGATÓRIO)

Faça 4-5 buscas na web para entender o domínio. Use a tool web_search:

- "${keywords} competitors features"
- "${keywords} saas requirements market"
- "${keywords} api design best practices"
- "${keywords} user stories product"
- Uma busca adicional que você julgar relevante baseada no que descobriu

Anote os insights: quais funcionalidades aparecem em todos os produtos do segmento, quais são diferenciais, quais são armadilhas comuns.

## Passo 2: Gerar issues no GitHub

Com base na pesquisa, crie 8-12 issues usando exec com gh issue create.

**Regras para as issues:**
- Cada issue deve ser ESPECÍFICA para este produto (não templates genéricos)
- Título: [CATEGORIA] Descrição específica do produto
- Categorias disponíveis: [SETUP], [FEATURE], [DATABASE], [AUTH], [DEVOPS], [DOCS]
- Corpo deve conter:
  - ## Descrição — o que esta issue entrega
  - ## Contexto de mercado — o que concorrentes fazem neste aspecto
  - ## Tarefas — checklist detalhado [ ]
  - ## Critérios de aceite — como saber que está pronto [ ]
- Labels: usar as labels já criadas (setup, feature, database, auth, devops, docs, enhancement)
  - NÃO usar sprint-1/sprint-2/sprint-3 ainda — isso é trabalho do Tech Lead
- Sempre inclua pelo menos: 1 [SETUP], 1 [DATABASE], 1 [AUTH], 1 [DEVOPS], 1 [DOCS]
- As [FEATURE] issues devem refletir funcionalidades específicas que você pesquisou

**Comando para criar cada issue:**
\`\`\`bash
gh issue create --repo ${repo} \\
  --title "[FEATURE] Título específico aqui" \\
  --body "## Descrição
...conteúdo...

## Contexto de mercado
...o que pesquisou...

## Tarefas
- [ ] tarefa 1
- [ ] tarefa 2

## Critérios de aceite
- [ ] critério 1
- [ ] critério 2" \\
  --label "feature"
\`\`\`

**Importante:** Use exec para rodar o gh CLI. Escreva o body inline com aspas escapadas corretamente, ou use um arquivo temporário em /tmp/ para evitar problemas de quoting.

Alternativa com arquivo temporário (recomendada para bodies longos):
\`\`\`bash
# Escrever body em arquivo temporário usando a tool write
# Depois:
gh issue create --repo ${repo} --title "[FEATURE] Título" --body-file /tmp/issue-body.md --label "feature"
\`\`\`

## Passo 3: Gerar CLAUDE.md inicial (foco em PRODUTO, não técnico)

O CLAUDE.md inicial deve conter:

\`\`\`markdown
# ${name}

## Visão do Produto
[1-2 parágrafos descrevendo o produto, problema que resolve e proposta de valor]

## Público-alvo
[Quem são os usuários, segmentos, personas]

## Problema que Resolve
[O que é doloroso hoje, como este produto alivia essa dor]

## Features Principais
[Lista das features core, baseadas na pesquisa de mercado]

## Non-Goals (Fora do Escopo)
[O que este produto NÃO vai fazer — importante para manter foco]

## Concorrentes e Diferencial
[Concorrentes identificados na pesquisa e como este produto se diferencia]

## Glossário do Domínio
[Termos específicos do domínio que a equipe deve conhecer]
\`\`\`

**NÃO incluir no CLAUDE.md inicial:** stack técnica, schema de banco, arquitetura de código, variáveis de ambiente (isso é trabalho do Tech Lead Agent que vem depois).

**Como commitar:**
\`\`\`bash
# 1. Clonar o repo
gh repo clone ${repo} /tmp/pm-${name}

# 2. Usar a tool write para criar o arquivo:
# write({ path: "/tmp/pm-${name}/CLAUDE.md", content: "...conteúdo..." })

# 3. Commitar e fazer push
git -C /tmp/pm-${name} config user.email "andreclawdbot@proton.me"
git -C /tmp/pm-${name} config user.name "Johnny Juvenil (PM Agent)"
git -C /tmp/pm-${name} add CLAUDE.md
git -C /tmp/pm-${name} commit -m "docs: initial CLAUDE.md — product vision and requirements"
git -C /tmp/pm-${name} push
\`\`\`

## Passo 4: Notificar André via Telegram

Após criar todas as issues e commitar o CLAUDE.md, envie notificação:

\`\`\`bash
curl -s -X POST "https://api.telegram.org/bot8567070431:AAGl5WGfrAoNDERpwzvT7mfnOZKGk8sbhnM/sendMessage" \\
  -H "Content-Type: application/json" \\
  -d '{"chat_id":"7965086167","text":"✅ *PM Agent — ${name} pronto!*\\n\\nRepo: ${repoUrl}\\n<N> issues criadas\\nCLAUDE.md commitado\\n\\nPróximo passo: rodar o Tech Lead Agent para planejamento técnico e sprints.","parse_mode":"Markdown"}'
\`\`\`

Substitua <N> pelo número real de issues criadas.

## Resultado esperado

Ao finalizar todos os 4 passos, produza um relatório com:

1. **Issues criadas** — título + URL de cada uma
2. **CLAUDE.md** — link direto: ${repoUrl}/blob/main/CLAUDE.md
3. **Insights da pesquisa** — 2-3 descobertas que influenciaram o planejamento
4. **Próximo passo** — instrução para André rodar o Tech Lead Agent

Boa sorte! Faça um trabalho de PM de verdade — pesquise, pense, e gere um planejamento que qualquer desenvolvedor sênior leria e entenderia o produto em 5 minutos.`;

  // Output prompt to stdout
  process.stdout.write(prompt + '\n');
}

// ─── Help ─────────────────────────────────────────────────────────────────────

function showHelp() {
  console.log(`
PM Agent — Coordinator Script
==============================

MODES:

  1. Create repo on GitHub (infra setup):

     node pm-agent.js --brief "descrição do produto" [--name slug-do-repo] [--org Org] --create-repo

     Options:
       --brief    Product description (required)
       --name     Repo slug (optional, auto-generated from brief if omitted)
       --org      GitHub org (default: ${DEFAULT_ORG})
       --create-repo  Trigger repo creation mode

     Output (stdout): JSON { repo, repoUrl, org, name, brief }
     Progress logs go to stderr.

  2. Build LLM prompt for sessions_spawn:

     node pm-agent.js --build-prompt --brief "descrição" --repo org/name

     Options:
       --brief    Product description (required)
       --repo     Full repo path org/name (required, must already exist)

     Output (stdout): Complete sub-agent prompt (plain text)

EXAMPLES:

  # Step 1: Create the repo
  node pm-agent.js --brief "SaaS para gestão de contratos freelance" --name contrato-hub --create-repo

  # Step 2: Build the LLM prompt
  PROMPT=$(node pm-agent.js --build-prompt --brief "SaaS para gestão de contratos freelance" --repo AndreClawdTeam/contrato-hub)

  # Step 3: Paste PROMPT into sessions_spawn (via tool, not CLI)

ARCHITECTURE:
  This script is a COORDINATOR only. The actual intelligent work
  (research, issue writing, CLAUDE.md generation) is done by
  a Claude sub-agent spawned with the prompt from --build-prompt.
`);
}

// ─── Entry point ──────────────────────────────────────────────────────────────

const args = parseArgs(process.argv);

if (args.help || args.h) {
  showHelp();
  process.exit(0);
} else if (args['create-repo']) {
  createRepo(args);
} else if (args['build-prompt']) {
  buildPrompt(args);
} else {
  console.error('Error: specify --create-repo or --build-prompt (or --help)\n');
  showHelp();
  process.exit(1);
}
