// Tiny JSON-RPC stdio client for end-to-end testing the godot-mcp-rts server.
// Spawns build/index.js as a subprocess, speaks line-delimited JSON over stdin/stdout,
// and exposes a `call(method, params)` helper plus a checked exit on failure.

import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, resolve, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export const REPO_ROOT = resolve(__dirname, '..', '..');
export const SERVER_PATH = join(REPO_ROOT, 'build', 'index.js');

export function startServer(extraEnv = {}) {
  const proc = spawn('node', [SERVER_PATH], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, ...extraEnv },
  });

  let stdoutBuf = '';
  let stderrBuf = '';
  const pending = new Map();
  let nextId = 1;

  proc.stdout.on('data', (chunk) => {
    stdoutBuf += chunk.toString();
    let nl;
    while ((nl = stdoutBuf.indexOf('\n')) >= 0) {
      const line = stdoutBuf.slice(0, nl).trim();
      stdoutBuf = stdoutBuf.slice(nl + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.id != null && pending.has(msg.id)) {
          pending.get(msg.id)(msg);
          pending.delete(msg.id);
        }
      } catch {
        // not JSON-RPC; probably a stray log
      }
    }
  });
  proc.stderr.on('data', (chunk) => {
    stderrBuf += chunk.toString();
  });

  function call(method, params, timeoutMs = 30000) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`timeout: ${method}`));
      }, timeoutMs);
      pending.set(id, (m) => {
        clearTimeout(t);
        if (m.error) {
          reject(new Error(`${method}: ${m.error.message || JSON.stringify(m.error)}`));
        } else {
          resolve(m);
        }
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  function notify(method, params = {}) {
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  }

  async function handshake() {
    await call('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'godot-mcp-rts-e2e', version: '0.0.1' },
    });
    notify('notifications/initialized');
  }

  function stop() {
    try { proc.kill(); } catch {}
  }

  return { proc, call, notify, handshake, stop, getStderr: () => stderrBuf };
}

// Tiny test runner: tracks pass/fail counts and prints results.
export function makeRunner() {
  let pass = 0;
  let fail = 0;
  function check(name, ok, detail = '') {
    if (ok) {
      pass++;
      console.log(`  PASS  ${name}${detail ? ' — ' + detail : ''}`);
    } else {
      fail++;
      console.log(`  FAIL  ${name}${detail ? ' — ' + detail : ''}`);
    }
  }
  function summary() {
    console.log(`\nResult: ${pass} passed, ${fail} failed`);
    return fail === 0;
  }
  return { check, summary, get pass() { return pass; }, get fail() { return fail; } };
}

// Convenience: extract the .text field from a tools/call response.
export function toolText(response) {
  return response?.result?.content?.[0]?.text || '';
}

export function isToolError(response) {
  return !!response?.result?.isError;
}
