import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { collectInstallation, evaluateInstallation, INSTALL_BASES, INSTALL_WORKFLOWS } from './fork-first-install.mjs';
import { canonical, hash, changedEntries } from '../.github/scripts/immutable-ci-evidence.mjs';
import { releaseManifestDigest, HISTORY_MANIFEST_DIGEST, REQUIRED_HISTORY, assertRequiredFailureHistory } from './fork-required-history.mjs';
const head = 'a'.repeat(40);
function fixture(baseRef) {
  const base = INSTALL_BASES[baseRef].base;
  const git = args => execFileSync('git', args, { encoding: 'buffer' });
  const parse = raw => raw.toString('utf8').slice(0,-1).split('\0').map(line => {
    const m = /^(\d{6}) (blob|commit) ([a-f0-9]{40})\t([\s\S]+)$/.exec(line);
    return { path: m[4], mode: m[1], type: m[2], sha: m[3] };
  });
  const before = parse(git(['ls-tree','-rz',base]));
  const afterMap = new Map(before.map(e=>[e.path,e]));
  const blobs = new Map();
  const paths = [...INSTALL_WORKFLOWS, ...readdirSync(new URL('../.github/scripts/',import.meta.url)).filter(p=>p.endsWith('.mjs')).map(p=>`.github/scripts/${p}`)];
  for (const path of paths) {
    const bytes=readFileSync(new URL(`../${path}`,import.meta.url));
    const sha=createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    blobs.set(sha, bytes); afterMap.set(path, { path, mode:'100644',type:'blob',sha });
  }
  const after=[...afterMap.values()].sort((a,b)=>a.path<b.path?-1:1);
  const contract={ bootstrap:true, baseRef, base, head, pr:42 };
  contract.firstInstall={version:1,baseRef,base,head,changesSha256:hash(canonical(changedEntries(before,after))),workflowBlobs:Object.fromEntries(INSTALL_WORKFLOWS.map(p=>[p,afterMap.get(p).sha]))};
  const x={before,after,contract,blobs,calls:[]};
  x.api=async p=>{
    x.calls.push(p);
    if(p===`git/commits/${base}`) return {sha:base,tree:{sha:'b'.repeat(40)}};
    if(p===`git/commits/${head}`) return {sha:head,tree:{sha:'c'.repeat(40)}};
    if(p.startsWith('git/trees/')) {const b=p.includes('b'.repeat(40)); return {sha:(b?'b':'c').repeat(40),truncated:false,tree:b?x.before:x.after};}
    if(p.startsWith('git/blobs/')) {const sha=p.slice(10), bytes=blobs.get(sha)??git(['cat-file','blob',sha]);return {sha,size:bytes.length,encoding:'base64',content:bytes.toString('base64')};}
    assert.fail(p);
  };
  return x;
}
for(const baseRef of Object.keys(INSTALL_BASES)) {
  test(`first install verifies full immutable inventory for ${baseRef}`,async()=>{
    const x=fixture(baseRef),e=await collectInstallation(x.api,x.contract);
    assert.doesNotThrow(()=>evaluateInstallation(x.contract,e));
    assert.equal(e.oldReviewDigest,INSTALL_BASES[baseRef].reviewDigest);
  });
  for(const [name,mutate] of [
    ['wrong base',x=>x.contract.base=head],['retarget',x=>x.contract.baseRef='other'],
    ['wrong inventory',x=>x.contract.firstInstall.changesSha256='0'.repeat(64)],
    ['wrong workflow blob',x=>x.contract.firstInstall.workflowBlobs[INSTALL_WORKFLOWS[0]]=head],
    ['missing producer',x=>x.after=x.after.filter(e=>e.path!=='.github/scripts/branch-freshness.mjs')],
    ['already installed',x=>x.before.push(x.after.find(e=>e.path===INSTALL_WORKFLOWS[0]))],
    ['runtime change',x=>x.after.push({path:'server/held.ts',type:'blob',mode:'100644',sha:head})],
    ['unrecognized workflow',x=>x.after.push({path:'.github/workflows/unknown.yml',type:'blob',mode:'100644',sha:head})],
    ['deleted check',x=>x.after=x.after.filter(e=>e.path!=='.github/scripts/check-pr-security.mjs')],
    ['symlink',x=>x.after.find(e=>e.path===INSTALL_WORKFLOWS[0]).mode='120000'],
  ]) test(`${baseRef} rejects ${name}`,async()=>{const x=fixture(baseRef);mutate(x);await assert.rejects(collectInstallation(x.api,x.contract));});
}
test('installation evidence is not transferable between review bases sharing a commit',async()=>{
  const x=fixture('review/validated-run-writes-base'),e=await collectInstallation(x.api,x.contract);
  x.contract.baseRef=x.contract.firstInstall.baseRef='review/progress-controls-base';
  assert.throws(()=>evaluateInstallation(x.contract,e));
});
test('all thirteen negative verdicts remain bound to release manifest',()=>{
  assert.equal(REQUIRED_HISTORY.failures.length,13);
  const c={pr:42,firstInstall:{head},lockfilePromotion:null};
  c.manifestDigest=releaseManifestDigest(c);
  assert.notEqual(c.manifestDigest,HISTORY_MANIFEST_DIGEST);
  const old=c.manifestDigest;c.firstInstall.head='b'.repeat(40);assert.notEqual(releaseManifestDigest(c),old);
  assert.throws(()=>assertRequiredFailureHistory(c,[]));
});
