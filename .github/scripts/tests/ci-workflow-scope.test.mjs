import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const workflow = name => readFileSync(new URL(`../../workflows/${name}.yml`, import.meta.url), 'utf8');
test('all applicable bases trigger ordinary CI, trusted freshness and artifact-only regeneration', () => {
  for (const name of ['pr', 'branch-freshness', 'refresh-lockfile']) {
    const source = workflow(name);
    for (const base of ['master', 'review/validated-run-writes-base', 'review/progress-controls-base']) assert.ok(source.includes(base));
  }
});
test('lockfile regeneration cannot push, auto-merge, or depend on a magic branch name', () => {
  const source = workflow('refresh-lockfile');
  assert.doesNotMatch(source, /contents: write|pull-requests: write|git push|gh pr merge|chore\/refresh-lockfile/);
  assert.match(source, /--lockfile-only --ignore-scripts --no-frozen-lockfile/);
  assert.match(source, /actions\/upload-artifact/);
  assert.match(source, /persist-credentials: false/);
  assert.doesNotMatch(workflow('pr'), /github\.head_ref != 'chore\/refresh-lockfile'/);
});
test('privileged freshness executes only immutable base code with ephemeral credentials', () => {
  const source = workflow('branch-freshness');
  assert.match(source, /github\.event\.pull_request\.base\.sha \|\| github\.sha/);
  assert.match(source, /persist-credentials: false/);
  assert.match(source, /GH_TOKEN: \$\{\{ github\.token \}\}/);
  assert.doesNotMatch(source, /pull_request\.head|pnpm install|secrets\./);
  // A selected dispatch ref would make github.sha candidate-controlled.
  const triggers = source.split(/^permissions:/m)[0];
  assert.deepEqual([...triggers.matchAll(/^  ([a-z_]+):/gm)].map(m => m[1]), ['pull_request_target', 'push']);
});

test('lockfile policy verifies from immutable base and grants no author/branch exception', () => {
  const source = workflow('pr');
  const policy = source.split('  typecheck_release_registry:')[0];
  assert.match(policy, /git archive "\$PR_BASE_SHA" \.github\/scripts/);
  assert.match(policy, /node "\$trusted\/\.github\/scripts\/lockfile-promotion\.mjs"/);
  assert.doesNotMatch(policy, /pull_request\.user\.login|github\.head_ref/);
  assert.match(workflow('commitperclip-review'), /actions: read/);
});
