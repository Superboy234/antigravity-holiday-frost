/**
 * Status file of the CDP daemon (antigravity/daemon-status.mjs).
 *
 * holiday-frost-status.json sits next to the config file. The daemon writes it on state transitions only
 * (attach, detach, hot reload, failed injection, port change, stop), so an old `updatedAt` is normal, and
 * a daemon that was killed leaves its last state behind: readers must check that `pid` is alive before
 * they trust `state`.
 *
 *   { schema: 1, pid, daemonVersion, daemonCommit, daemonStartedAt, updatedAt,
 *     state: 'attached' | 'searching' | 'stopped', port, portSource, appVersion, attachedTargets,
 *     lastInjectedAt, lastError: { message, at } | null, hotReloadCount, hotReloadedAt }
 *
 * Times are ISO strings or null. lastError is the latest failure and stays after a recovery: compare its
 * `at` with `lastInjectedAt`.
 */
import fs from 'node:fs';
import path from 'node:path';

export const DAEMON_STATUS_SCHEMA = 1;
export const DAEMON_STATUS_FILE_NAME = 'holiday-frost-status.json';

export function getDaemonStatusPath(configPath) {
  return path.join(path.dirname(path.resolve(configPath)), DAEMON_STATUS_FILE_NAME);
}

/** Write the file through a temporary one and a rename. Never throws; returns whether it was written. */
export function writeDaemonStatus(statusPath, status) {
  let tmpPath = null;
  try {
    const text = JSON.stringify({ schema: DAEMON_STATUS_SCHEMA, ...status }, null, 2) + '\n';
    fs.mkdirSync(path.dirname(statusPath), { recursive: true });
    tmpPath = `${statusPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, text, 'utf8');
    fs.renameSync(tmpPath, statusPath);
    return true;
  } catch {
    // Windows refuses the rename while a reader holds the file open: the next transition writes again
    try {
      if (tmpPath) fs.unlinkSync(tmpPath);
    } catch {}
    return false;
  }
}

/** The parsed status, or null when the file is missing, corrupt or of another schema. */
export function readDaemonStatus(statusPath) {
  try {
    const raw = fs.readFileSync(statusPath, 'utf8');
    const status = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw);
    return status && typeof status === 'object' && status.schema === DAEMON_STATUS_SCHEMA ? status : null;
  } catch {
    return null;
  }
}
