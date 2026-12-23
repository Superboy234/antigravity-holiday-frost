/**
 * Antigravity Holiday Frost — Git/GitHub Update Checker & Fast-Forward Updater (antigravity/updater.mjs)
 * Zero external dependencies. Safe read-only check + local fast-forward with dirty-tree protection.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '..');
const GITHUB_REPO = 'Superboy234/antigravity-holiday-frost';
const REMOTE_REF = 'refs/remotes/origin/main';
const REMOTE_FETCH_REFSPEC = `+refs/heads/main:${REMOTE_REF}`;

/** Environment for every git call; read per call so that later changes to process.env still count. */
function gitEnv() {
  return {
    // Let git itself end a transfer that has stalled for 10 s. Our own time limit only ends git's
    // wrapper process on Windows; git-remote-http would stay connected for as long as the stall lasts.
    GIT_HTTP_LOW_SPEED_LIMIT: '1',
    GIT_HTTP_LOW_SPEED_TIME: '10',
    ...process.env,
    // Never ask for anything: the daemon has no terminal, and a login window from a hidden process
    // would appear out of nowhere. Credentials that are already stored keep working.
    GIT_TERMINAL_PROMPT: '0',
    GIT_ASKPASS: '',
    GCM_INTERACTIVE: 'never',
    // `git status` must not lock and rewrite the index just to cache file times: the build info is
    // also read while an update, or the user's own git command, is running in the checkout.
    GIT_OPTIONAL_LOCKS: '0'
  };
}

function runGit(args, { cwd = REPO_ROOT, timeoutMs = 12000 } = {}) {
  return new Promise((resolve) => {
    execFile(
      'git',
      args,
      { cwd, env: gitEnv(), timeout: timeoutMs, windowsHide: true, maxBuffer: 256 * 1024 },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          code: err ? err.code ?? 1 : 0,
          stdout: String(stdout || '').trim(),
          stderr: String(stderr || '').trim()
        });
      }
    );
  });
}

export function readLocalPackageVersion(repoRoot = REPO_ROOT) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
    return String(pkg.version || '0.0.0');
  } catch {
    return '0.0.0';
  }
}

export async function getLocalBuildInfo(repoRoot = REPO_ROOT) {
  const version = readLocalPackageVersion(repoRoot);
  const isGitRepo = fs.existsSync(path.join(repoRoot, '.git'));
  if (!isGitRepo) {
    return {
      version,
      isGitRepo: false,
      branch: null,
      commit: null,
      dirty: false
    };
  }
  const [headRes, branchRes, statusRes] = await Promise.all([
    runGit(['rev-parse', '--short', 'HEAD'], { cwd: repoRoot }),
    runGit(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repoRoot }),
    // Tracked files only: a stray package-lock.json, .vscode/ or notes file is not a local edit that
    // a fast-forward could clobber (the merge refuses to overwrite untracked files, see runApply).
    runGit(['status', '--porcelain', '--untracked-files=no'], { cwd: repoRoot })
  ]);
  return {
    version,
    isGitRepo: true,
    branch: branchRes.ok ? branchRes.stdout : null,
    commit: headRes.ok ? headRes.stdout : null,
    // Unknown counts as dirty: no update may run on a checkout whose state cannot be read.
    dirty: statusRes.ok ? statusRes.stdout.length > 0 : true
  };
}

async function fetchLatestRemoteCommitViaApi() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/commits/main`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'antigravity-holiday-frost-updater'
      },
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const sha = typeof data?.sha === 'string' ? data.sha.slice(0, 7) : null;
    const subject = typeof data?.commit?.message === 'string' ? data.commit.message.split('\n')[0] : '';
    return sha ? { sha, subject } : null;
  } catch {
    return null;
  }
}

/**
 * Node cannot reload a module it has imported, so an update that touches one needs a new daemon
 * process. Every module under antigravity/ and src/ counts, so new ones are covered; a needless
 * restart costs a second, a missed one leaves old code running. install.mjs is never loaded by the
 * daemon, and engine-core.js / runtime-bootstrap.js are read from disk on every injection.
 */
export function changesNeedDaemonRestart(changedFiles) {
  return changedFiles.some((f) => /^(?:antigravity|src)\/.+\.mjs$/.test(f) && f !== 'antigravity/install.mjs');
}

/**
 * One update request at a time in this process: two windows asking at once would otherwise run
 * concurrent fetches and merges in the same checkout and fail on git's lock files.
 */
let lastRequest = Promise.resolve();
function enqueue(task) {
  const request = lastRequest.then(task);
  lastRequest = request.catch(() => {});
  return request;
}

/** The check that is running or waiting: on a stalled connection a second window waits for its answer. */
let sharedCheck = null; // { repoRoot, request }

export function checkForUpdates(repoRoot = REPO_ROOT) {
  if (sharedCheck?.repoRoot === repoRoot) return sharedCheck.request;
  const mine = { repoRoot, request: enqueue(() => runCheck(repoRoot)) };
  const release = () => {
    if (sharedCheck === mine) sharedCheck = null;
  };
  mine.request.then(release, release);
  sharedCheck = mine;
  return mine.request;
}

export function applyUpdate(repoRoot = REPO_ROOT) {
  sharedCheck = null; // its answer would describe the state before this update
  return enqueue(() => runApply(repoRoot));
}

async function runCheck(repoRoot) {
  const local = await getLocalBuildInfo(repoRoot);
  const checkedAt = new Date().toISOString();

  if (!local.isGitRepo) {
    const remote = await fetchLatestRemoteCommitViaApi();
    return {
      ok: Boolean(remote),
      status: remote ? 'non_git_install' : 'error',
      checkedAt,
      localVersion: local.version,
      localCommit: null,
      remoteCommit: remote?.sha || null,
      remoteSubject: remote?.subject || '',
      behindCount: 0,
      dirty: false,
      canAutoUpdate: false,
      message: remote
        ? `遠端最新提交 ${remote.sha}（本機非 git 目錄，請重新下載或 clone 更新）`
        : '無法連線至 GitHub 檢查更新'
    };
  }

  const failed = (message) => ({
    ok: false,
    status: 'error',
    checkedAt,
    localVersion: local.version,
    localCommit: local.commit,
    remoteCommit: null,
    remoteSubject: '',
    behindCount: 0,
    dirty: local.dirty,
    canAutoUpdate: false,
    message
  });

  // Name the destination ref: a bare `git fetch origin main` only updates origin/main when the
  // clone's own refspec covers it, which a single-branch or tag clone (`--branch v1.6.0`) does not.
  const fetchRes = await runGit(['fetch', '--quiet', 'origin', REMOTE_FETCH_REFSPEC], {
    cwd: repoRoot,
    timeoutMs: 15000
  });
  if (!fetchRes.ok) {
    return failed(fetchRes.stderr || 'git fetch 失敗（請檢查網路連線）');
  }

  const [countRes, remoteRes] = await Promise.all([
    runGit(['rev-list', '--left-right', '--count', `HEAD...${REMOTE_REF}`], { cwd: repoRoot }),
    runGit(['log', '-1', '--format=%h%n%s', REMOTE_REF], { cwd: repoRoot })
  ]);

  // A comparison that could not be made is an error, never "0 commits behind".
  const counts = countRes.ok ? /^(\d+)\s+(\d+)$/.exec(countRes.stdout) : null;
  const [remoteCommit = '', remoteSubject = ''] = remoteRes.ok ? remoteRes.stdout.split(/\r?\n/) : [];
  if (!counts || !remoteCommit) {
    const detail = (countRes.stderr || remoteRes.stderr).split(/\r?\n/)[0];
    return failed(`無法比對本機與遠端的提交（git 查詢失敗）${detail ? `：${detail}` : ''}`);
  }
  const aheadCount = Number.parseInt(counts[1], 10);
  const behindCount = Number.parseInt(counts[2], 10);

  let status = 'up_to_date';
  let message = `已是最新版本 (${local.commit || local.version})`;
  if (behindCount > 0 && aheadCount > 0) {
    status = 'diverged';
    message = `本機與遠端已分歧（領先 ${aheadCount}、落後 ${behindCount} 個提交），無法自動更新，請手動合併`;
  } else if (behindCount > 0) {
    status = 'update_available';
    message = `發現新版本：落後 ${behindCount} 個提交 (${remoteCommit})${local.dirty ? '；本機有未提交變更，無法自動更新' : ''}`;
  } else if (aheadCount > 0) {
    status = 'ahead';
    message = `本機領先遠端 ${aheadCount} 個提交 (${local.commit})`;
  }

  return {
    ok: true,
    status,
    checkedAt,
    localVersion: local.version,
    localCommit: local.commit,
    remoteCommit,
    remoteSubject,
    behindCount,
    aheadCount,
    dirty: local.dirty,
    canAutoUpdate: status === 'update_available' && !local.dirty,
    message
  };
}

const splitNul = (text) => text.split('\0').filter(Boolean);

/** Files the pending update adds that already exist here (untracked): they belong to the user. */
async function listUpdateAdditions(repoRoot) {
  const res = await runGit(['diff', '--name-only', '--no-renames', '--diff-filter=A', '-z', 'HEAD', REMOTE_REF], {
    cwd: repoRoot
  });
  return res.ok ? splitNul(res.stdout).filter((file) => fs.existsSync(path.join(repoRoot, file))) : null;
}

/**
 * Take back a fast-forward that stopped half-way. When git cannot replace a file (on Windows: one that
 * another program holds open) it leaves the files it has already written, with HEAD unmoved: a mix of two
 * versions that also looks like local edits and would block every later update.
 *
 * Only what the update itself wrote is touched: a file counts when its content is exactly the one in
 * the new version. Anything else, such as an edit made meanwhile, stays as it is. `untrackedBefore` is
 * the result of listUpdateAdditions() from before the update.
 *
 * Nothing is touched while another git command holds the index (the files may be the ones it is writing) or
 * when the index is neither the old nor the new version. Added files go last, and only when every changed
 * file is back: new modules without the files that import them are harmless, the reverse does not start.
 */
export async function undoPartialUpdate(repoRoot, { untrackedBefore }) {
  const lockRes = await runGit(['rev-parse', '--git-path', 'index.lock'], { cwd: repoRoot });
  if (!lockRes.ok || fs.existsSync(path.resolve(repoRoot, lockRes.stdout))) return { undone: 0, clean: false };

  // Every file and the index are written, only the branch could not be moved. Restoring from the index would
  // change nothing then; read-tree goes back to HEAD, and refuses as a whole if a file was edited meanwhile.
  const [indexTree, updateTree] = await Promise.all([
    runGit(['write-tree'], { cwd: repoRoot }),
    runGit(['rev-parse', `${REMOTE_REF}^{tree}`], { cwd: repoRoot })
  ]);
  if (indexTree.ok && updateTree.ok && indexTree.stdout === updateTree.stdout) {
    await runGit(['update-index', '-q', '--refresh'], { cwd: repoRoot });
    const res = await runGit(['read-tree', '-m', '-u', REMOTE_REF, 'HEAD'], { cwd: repoRoot, timeoutMs: 0 });
    return { undone: res.ok ? 1 : 0, clean: res.ok && !(await getLocalBuildInfo(repoRoot)).dirty };
  }

  const listChanged = () => runGit(['diff', '--name-only', '--no-renames', '-z', 'HEAD', '--'], { cwd: repoRoot });
  const [stagedRes, changedRes, foreignRes] = await Promise.all([
    runGit(['diff', '--cached', '--quiet', 'HEAD', '--'], { cwd: repoRoot }),
    listChanged(),
    runGit(['diff', '--name-only', '--no-renames', '-z', REMOTE_REF, '--'], { cwd: repoRoot })
  ]);
  if (!stagedRes.ok || !changedRes.ok || !foreignRes.ok || !untrackedBefore) return { undone: 0, clean: false };

  let undone = 0;
  const notFromUpdate = new Set(splitNul(foreignRes.stdout));
  const written = splitNul(changedRes.stdout).filter((file) => {
    const stat = fs.lstatSync(path.join(repoRoot, file), { throwIfNoEntry: false });
    // Gone: removed by the update, or git could not write the new version after deleting the old one
    if (!stat) return true;
    // A folder in the place of a file is not from the update, and a checkout would delete its content
    return !stat.isDirectory() && !notFromUpdate.has(file);
  });
  if (written.length) {
    const res = await runGit(['--literal-pathspecs', 'checkout', '--quiet', '--', ...written], {
      cwd: repoRoot,
      timeoutMs: 0
    });
    if (!res.ok) return { undone, clean: false };
    undone += written.length;
  }
  const remaining = await listChanged();
  if (!remaining.ok || remaining.stdout) return { undone, clean: false };

  const additions = await listUpdateAdditions(repoRoot);
  let clean = additions !== null;
  for (const file of additions ?? []) {
    if (untrackedBefore.has(file)) continue;
    const [here, hereRaw, there] = await Promise.all([
      runGit(['hash-object', '--', file], { cwd: repoRoot }),
      runGit(['hash-object', '--no-filters', '--', file], { cwd: repoRoot }), // stored with CRLF line ends
      runGit(['rev-parse', `${REMOTE_REF}:${file}`], { cwd: repoRoot })
    ]);
    if (!there.ok || (here.stdout !== there.stdout && hereRaw.stdout !== there.stdout)) {
      clean = false; // half-written, or the user's: it stays, and git will refuse the next update over it
      continue;
    }
    try {
      fs.unlinkSync(path.join(repoRoot, file));
      undone += 1;
    } catch {
      clean = false;
    }
  }
  return { undone, clean: clean && !(await getLocalBuildInfo(repoRoot)).dirty };
}

async function runApply(repoRoot) {
  // Not checkForUpdates(): that would wait in the queue behind this very request.
  const pre = await runCheck(repoRoot);
  if (!pre.ok) {
    return { ...pre, applied: false, needsDaemonRestart: false };
  }
  if (!pre.canAutoUpdate) {
    return {
      ...pre,
      applied: false,
      needsDaemonRestart: false,
      message: pre.dirty
        ? '本機工作區有未提交變更，已取消自動拉取以保護您的修改'
        : pre.message
    };
  }

  const prevHead = pre.localCommit;
  const diffRes = await runGit(['diff', '--name-only', `HEAD..${REMOTE_REF}`], { cwd: repoRoot });
  const changedFiles = diffRes.ok ? diffRes.stdout.split(/\r?\n/).filter(Boolean) : [];

  const present = await listUpdateAdditions(repoRoot);
  const untrackedBefore = present && new Set(present);
  const headBefore = await runGit(['rev-parse', 'HEAD'], { cwd: repoRoot });

  // The check above has just fetched, so this is purely local. It has no time limit on purpose:
  // on Windows a timeout only ends git's wrapper process, the real git.exe would finish the update
  // after we reported a failure, and stopping git half-way through a checkout is worse than waiting.
  // --no-stat: the summary is printed after HEAD has moved, and failing there would look like no update.
  // --no-overwrite-ignore: by default git replaces files the user ignores (.git/info/exclude) without a word.
  const mergeRes = await runGit(['merge', '--ff-only', '--no-stat', '--no-overwrite-ignore', REMOTE_REF], {
    cwd: repoRoot,
    timeoutMs: 0
  });
  if (!mergeRes.ok) {
    let message = mergeRes.stderr || 'git merge --ff-only 失敗';
    const headAfter = await runGit(['rev-parse', 'HEAD'], { cwd: repoRoot });
    if (message.includes('index.lock')) {
      // Git takes this lock before it writes anything, so there is nothing to take back
      message = `外掛資料夾正被另一個 git 指令使用，這次沒有更新；若確定沒有其他 git 在執行，請刪除 .git/index.lock（${message.split(/\r?\n/)[0]}）`;
    } else if (headBefore.ok && headAfter.ok && headBefore.stdout === headAfter.stdout) {
      const { undone, clean } = await undoPartialUpdate(repoRoot, { untrackedBefore });
      const reason = message.split(/\r?\n/)[0];
      if (!clean) message = `更新中斷，且未能完全還原；請在外掛資料夾執行 git status 查看（${reason}）`;
      else if (undone > 0) message = `更新中斷，已還原成更新前的狀態；請關閉占用外掛檔案的程式後再試（${reason}）`;
    }
    return {
      ...pre,
      ok: false,
      applied: false,
      needsDaemonRestart: false,
      message
    };
  }

  const after = await getLocalBuildInfo(repoRoot);
  // An unreadable file list is not "nothing changed": restart to be sure.
  const needsDaemonRestart = !diffRes.ok || changesNeedDaemonRestart(changedFiles);

  return {
    ok: true,
    status: 'updated',
    applied: true,
    prevCommit: prevHead,
    localVersion: after.version,
    localCommit: after.commit,
    remoteCommit: after.commit,
    changedFiles,
    needsDaemonRestart,
    checkedAt: new Date().toISOString(),
    message: `已更新至 v${after.version} (${after.commit}) 並完成熱重載`
  };
}
