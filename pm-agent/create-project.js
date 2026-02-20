#!/usr/bin/env node
/**
 * PM Agent — Project Creation Script
 *
 * Usage:
 *   node create-project.js --name <repo-name> --brief <description> [--org <org>] [--issues <json-file>] [--dry-run]
 *
 * Or pipe JSON config:
 *   echo '<json>' | node create-project.js --stdin
 *
 * JSON config format:
 * {
 *   "name": "my-project",
 *   "brief": "A REST API for...",
 *   "org": "AndreClawdTeam",  // optional, defaults to AndreClawdTeam
 *   "issues": [
 *     {
 *       "title": "Issue title",
 *       "body": "## Description\n...\n## Acceptance Criteria\n...\n## Estimate\n~2h",
 *       "labels": ["setup"],
 *       "assignees": ["atreib"]
 *     }
 *   ]
 * }
 */

import { execSync, spawnSync } from 'child_process';
import { readFileSync, existsSync } from 'fs';

// ─── Config ──────────────────────────────────────────────────────────────────

const DEFAULT_ORG = 'AndreClawdTeam';
const DEFAULT_ADMIN = 'atreib';
const TELEGRAM_TOKEN = '8567070431:AAGl5WGfrAoNDERpwzvT7mfnOZKGk8sbhnM';
const TELEGRAM_CHAT_ID = '7965086167';

// ─── Args parsing ─────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      args[key] = val;
    }
  }
  return args;
}

// ─── Shell helpers ─────────────────────────────────────────────────────────────

function run(cmd, { silent = false, dry = false } = {}) {
  if (dry) {
    console.log(`[DRY RUN] ${cmd}`);
    return '';
  }
  if (!silent) console.log(`$ ${cmd}`);
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  } catch (err) {
    console.error(`Error running: ${cmd}`);
    console.error(err.stderr || err.message);
    throw err;
  }
}

function gh(args, { silent = false, dry = false } = {}) {
  return run(`gh ${args}`, { silent, dry });
}

// ─── Telegram notification ─────────────────────────────────────────────────────

function sendTelegram(text) {
  const payload = JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text, parse_mode: 'Markdown' });
  const result = spawnSync('curl', [
    '-s', '-X', 'POST',
    `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`,
    '-H', 'Content-Type: application/json',
    '-d', payload
  ], { encoding: 'utf8' });
  if (result.error) {
    console.warn('Telegram notification failed:', result.error.message);
  } else {
    console.log('Telegram notification sent.');
  }
}

// ─── Issue creation ────────────────────────────────────────────────────────────

function ensureLabels(org, repo, labels, dry = false) {
  const existing = JSON.parse(gh(`label list --repo ${org}/${repo} --json name`, { silent: true, dry: false }) || '[]');
  const existingNames = new Set(existing.map(l => l.name));

  const labelColors = {
    setup:   'e4e669',
    feature: '0075ca',
    docs:    '0052cc',
    devops:  'bfd4f2',
    chore:   'eeeeee',
    bug:     'd73a4a',
    enhancement: 'a2eeef',
  };

  for (const label of labels) {
    if (!existingNames.has(label)) {
      const color = labelColors[label] || 'cccccc';
      try {
        gh(`label create "${label}" --repo ${org}/${repo} --color "${color}" --force`, { silent: false, dry });
      } catch {
        // Label might already exist with different casing, ignore
      }
    }
  }
}

function createIssue(org, repo, issue, dry = false) {
  const { title, body, labels = [], assignees = [DEFAULT_ADMIN] } = issue;

  // Write body to temp file to avoid shell quoting issues
  const tmpFile = `/tmp/issue-body-${Date.now()}.md`;
  if (!dry) {
    import('fs').then(({ writeFileSync }) => writeFileSync(tmpFile, body, 'utf8'));
    // Sync write
    execSync(`cat > "${tmpFile}"`, { input: body, encoding: 'utf8' });
  }

  const labelFlag = labels.length ? `--label "${labels.join(',')}"` : '';
  const assigneeFlag = assignees.length ? `--assignee "${assignees.join(',')}"` : '';

  const cmd = `gh issue create --repo ${org}/${repo} --title "${title.replace(/"/g, '\\"')}" --body-file "${tmpFile}" ${labelFlag} ${assigneeFlag}`;

  if (dry) {
    console.log(`[DRY RUN] Create issue: ${title}`);
    return `https://github.com/${org}/${repo}/issues/0`;
  }

  try {
    const url = run(cmd);
    // Clean up temp file
    try { run(`rm -f "${tmpFile}"`, { silent: true }); } catch {}
    return url;
  } catch (err) {
    try { run(`rm -f "${tmpFile}"`, { silent: true }); } catch {}
    throw err;
  }
}

// ─── Default issues builder ────────────────────────────────────────────────────

function buildDefaultIssues(name, brief) {
  return [
    {
      title: `[SETUP] Project scaffolding — ${name}`,
      labels: ['setup'],
      assignees: [DEFAULT_ADMIN],
      body: `## Description
Initialize the project repository with the standard stack: Node.js + TypeScript + Express + Drizzle + PostgreSQL.

## Brief
${brief}

## Tasks
- [ ] Initialize \`package.json\` with TypeScript + ESLint + Prettier
- [ ] Configure \`tsconfig.json\` for strict mode
- [ ] Set up Express app skeleton with health check endpoint \`GET /health\`
- [ ] Configure Drizzle ORM with PostgreSQL connection
- [ ] Add \`.env.example\` with required environment variables
- [ ] Create \`docker-compose.yml\` for local development (Postgres container)
- [ ] Add \`.gitignore\`, \`README.md\` stub

## Acceptance Criteria
- [ ] \`npm run dev\` starts the server without errors
- [ ] \`GET /health\` returns \`{ status: "ok" }\`
- [ ] \`npm run build\` produces clean TypeScript output
- [ ] \`npm run lint\` passes with zero warnings
- [ ] Postgres connects via Drizzle without errors

## Estimate
~3h`,
    },
    {
      title: `[DEVOPS] CI/CD pipeline — ${name}`,
      labels: ['devops'],
      assignees: [DEFAULT_ADMIN],
      body: `## Description
Set up GitHub Actions CI pipeline and deployment workflow to the VPS.

## Tasks
- [ ] Create \`.github/workflows/ci.yml\` — runs lint, build, test on PRs
- [ ] Create \`.github/workflows/deploy.yml\` — deploys to VPS on push to \`main\`
- [ ] Configure SSH deploy key as GitHub secret
- [ ] Add Dockerfile for production build
- [ ] Set up health check after deploy

## Acceptance Criteria
- [ ] CI runs on every PR and fails if lint/build/test fails
- [ ] Merge to \`main\` triggers deploy to VPS at \`138.197.19.184\`
- [ ] Docker container runs on VPS at \`/home/clawdbot/workspace/coding/${name}\`
- [ ] Deploy completes in under 3 minutes

## Estimate
~4h`,
    },
    {
      title: `[FEATURE] Core data model — ${name}`,
      labels: ['feature'],
      assignees: [DEFAULT_ADMIN],
      body: `## Description
Define the core database schema using Drizzle ORM based on the project brief.

## Brief
${brief}

## Tasks
- [ ] Identify all core entities and their relationships
- [ ] Create Drizzle schema files in \`src/db/schema/\`
- [ ] Write initial migration
- [ ] Add seed script for local development data
- [ ] Document the data model in a schema diagram (ASCII or Mermaid)

## Acceptance Criteria
- [ ] All core entities have corresponding Drizzle schema definitions
- [ ] Migrations run cleanly with \`npm run db:migrate\`
- [ ] Seed script populates development database successfully
- [ ] Schema is documented and reviewable

## Estimate
~4h`,
    },
    {
      title: `[FEATURE] Core API endpoints — ${name}`,
      labels: ['feature'],
      assignees: [DEFAULT_ADMIN],
      body: `## Description
Implement the primary REST API endpoints based on the project brief. These are the minimum viable endpoints for the first working version.

## Brief
${brief}

## Tasks
- [ ] Define API contract (routes, request/response shapes) in \`docs/api.md\`
- [ ] Implement CRUD endpoints for core entities
- [ ] Add input validation (Zod or similar)
- [ ] Add error handling middleware
- [ ] Write unit tests for each endpoint

## Acceptance Criteria
- [ ] All endpoints return correct HTTP status codes
- [ ] Invalid input returns structured \`400\` error with field-level messages
- [ ] All endpoints have corresponding Vitest tests
- [ ] API contract is documented in \`docs/api.md\`

## Estimate
~6h`,
    },
    {
      title: `[FEATURE] Authentication & authorization — ${name}`,
      labels: ['feature'],
      assignees: [DEFAULT_ADMIN],
      body: `## Description
Implement JWT-based authentication so the API is secured from the start.

## Tasks
- [ ] Add \`POST /auth/register\` — create user account
- [ ] Add \`POST /auth/login\` — returns JWT access token
- [ ] Add JWT middleware to protect routes
- [ ] Store hashed passwords (bcrypt)
- [ ] Add \`users\` table to schema
- [ ] Document auth flow in \`docs/auth.md\`

## Acceptance Criteria
- [ ] Unauthenticated requests to protected routes return \`401\`
- [ ] Passwords are never stored in plain text
- [ ] JWTs expire and are validated correctly
- [ ] Register + login flow works end-to-end with Postman/curl

## Estimate
~4h`,
    },
    {
      title: `[DOCS] Project documentation — ${name}`,
      labels: ['docs'],
      assignees: [DEFAULT_ADMIN],
      body: `## Description
Write the project README and developer setup guide so anyone can onboard in under 10 minutes.

## Tasks
- [ ] Write \`README.md\` with: project overview, tech stack, local setup steps
- [ ] Document environment variables in \`.env.example\`
- [ ] Add \`CONTRIBUTING.md\` with PR workflow and branch naming
- [ ] Add API reference in \`docs/api.md\`
- [ ] Add architecture diagram (ASCII or Mermaid)

## Acceptance Criteria
- [ ] A new developer can run the project locally following only the README
- [ ] All environment variables are documented
- [ ] API endpoints are listed with example requests/responses

## Estimate
~2h`,
    },
  ];
}

// ─── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const args = parseArgs(process.argv);
  const dry = args['dry-run'] === true;

  let config;

  if (args.stdin) {
    // Read JSON from stdin
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    config = JSON.parse(Buffer.concat(chunks).toString());
  } else if (args.config) {
    config = JSON.parse(readFileSync(args.config, 'utf8'));
  } else {
    // Build from CLI args
    if (!args.name) {
      console.error('Usage: node create-project.js --name <repo-name> --brief "<description>" [--org <org>] [--dry-run]');
      process.exit(1);
    }
    config = {
      name: args.name,
      brief: args.brief || `Project: ${args.name}`,
      org: args.org || DEFAULT_ORG,
      issues: null, // will use defaults
    };
  }

  const { name, brief, org = DEFAULT_ORG, issues: customIssues = null } = config;
  const issues = customIssues || buildDefaultIssues(name, brief);

  console.log(`\n🚀 PM Agent — Creating project: ${name}`);
  console.log(`   Org:    ${org}`);
  console.log(`   Issues: ${issues.length}`);
  if (dry) console.log('   Mode:   DRY RUN (no changes will be made)\n');

  // 1. Create GitHub repo
  console.log('\n[1/4] Creating GitHub repository...');
  if (!dry) {
    try {
      gh(`repo create ${org}/${name} --private --description "${brief.replace(/"/g, '\\"')}"`, { dry });
      console.log(`✓ Repo created: https://github.com/${org}/${name}`);
    } catch (err) {
      if (err.message?.includes('already exists') || err.stderr?.includes('already exists')) {
        console.log(`⚠ Repo already exists, continuing...`);
      } else {
        throw err;
      }
    }
  } else {
    console.log(`[DRY RUN] Would create: https://github.com/${org}/${name}`);
  }

  // 2. Add atreib as admin
  console.log('\n[2/4] Adding @atreib as admin...');
  if (!dry) {
    try {
      gh(`api -X PUT /repos/${org}/${name}/collaborators/${DEFAULT_ADMIN} -f permission=admin`, { dry });
      console.log(`✓ @${DEFAULT_ADMIN} added as admin`);
    } catch (err) {
      console.warn(`⚠ Could not add ${DEFAULT_ADMIN} as collaborator (may already be org admin):`, err.message);
    }
  } else {
    console.log(`[DRY RUN] Would add @${DEFAULT_ADMIN} as admin`);
  }

  // 3. Ensure labels exist and create issues
  console.log('\n[3/4] Creating GitHub issues...');
  const allLabels = [...new Set(issues.flatMap(i => i.labels || []))];
  if (!dry && allLabels.length > 0) {
    ensureLabels(org, name, allLabels, dry);
  }

  const createdUrls = [];
  for (const [i, issue] of issues.entries()) {
    console.log(`  Creating issue ${i + 1}/${issues.length}: ${issue.title}`);
    try {
      const url = createIssue(org, name, issue, dry);
      createdUrls.push({ title: issue.title, url });
      console.log(`  ✓ ${url}`);
    } catch (err) {
      console.error(`  ✗ Failed to create issue "${issue.title}":`, err.message);
    }
  }

  // 4. Notify André
  console.log('\n[4/4] Notifying André via Telegram...');
  const repoUrl = `https://github.com/${org}/${name}`;
  const issueList = createdUrls.map((i, idx) => `${idx + 1}. ${i.title}`).join('\n');
  const message = `🚀 *New project created!*

*Repo:* [${org}/${name}](${repoUrl})
*Brief:* ${brief}

*${createdUrls.length} issues created:*
${issueList}

*Suggested start:* Issue #1 — project scaffolding.
Ready to build! 🏗`;

  if (!dry) {
    sendTelegram(message);
  } else {
    console.log('[DRY RUN] Would send Telegram:');
    console.log(message);
  }

  console.log('\n✅ Done!');
  console.log(`   Repo:   ${repoUrl}`);
  console.log(`   Issues: ${createdUrls.length} created`);

  return { repoUrl, issues: createdUrls };
}

main().catch(err => {
  console.error('\n❌ Error:', err.message);
  process.exit(1);
});
