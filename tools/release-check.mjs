// tools/release-check.mjs — 发布前门禁：版本/CHANGELOG + 单测 + HHub parity + git 状态。
//
// 为什么 parity 放在这里而不是 GitHub Actions：
//   HHub 主体不是公开仓库，公开 CI 拉不到它的解析器；发布必须在有 HHub 源码的机器上
//   跑一次实时 parity。CI 仍跑 `npm test`（本库自身回归）。
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const REPO = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const HHUB = process.env.HHUB_ROOT || path.resolve(REPO, '..');
const pkg = JSON.parse(readFileSync(path.join(REPO, 'package.json'), 'utf8'));
const version = pkg.version;

function run(name, cmd, args, opts) {
    process.stdout.write(`\n▶ ${name}\n`);
    execFileSync(cmd, args, { cwd: REPO, stdio: 'inherit', env: process.env, ...(opts || {}) });
}

function fail(msg) {
    console.error('\n❌ ' + msg);
    process.exit(1);
}

console.log(`发布检查：${pkg.name}@${version}`);
if (!/^\d+\.\d+\.\d+$/.test(version)) fail('package.json version 不是 x.y.z：' + version);

const changelog = readFileSync(path.join(REPO, 'CHANGELOG.md'), 'utf8');
if (!changelog.includes('## ' + version + ' ')) fail('CHANGELOG.md 没有 ' + version + ' 的条目');

if (!existsSync(path.join(HHUB, 'static/js/social/preview'))) {
    fail('找不到 HHub 源码（HHUB_ROOT=' + HHUB + '）；发布必须跑实时 parity');
}

let status = '';
try { status = execFileSync('git', ['status', '--porcelain'], { cwd: REPO, encoding: 'utf8' }).trim(); }
catch (e) { fail('不是 git 仓库或 git 不可用'); }
if (status) fail('工作区不干净，先提交/清理：\n' + status);

run('node 自测', 'npm', ['test']);
run('HHub 实时 parity', 'npm', ['run', 'parity'], { env: { ...process.env, HHUB_ROOT: HHUB } });

try {
    const tags = execFileSync('git', ['tag', '--list', 'v' + version], { cwd: REPO, encoding: 'utf8' }).trim();
    if (tags) fail('tag v' + version + ' 已存在');
} catch (e) { /* ignore */ }

console.log(`\n✅ 发布检查通过：${version}`);
console.log('   下一步：');
console.log('   git tag v' + version);
console.log('   git push origin main --tags');
console.log('   gh release create v' + version + ' --title "v' + version + '" --notes "...\"');
