#!/usr/bin/env node
// End-to-end test for test_take_screenshot via the live game IPC.
//
// What this validates:
//   - run_project successfully launches a Godot game in debug mode
//   - TestController._process() polls the .mcp_screenshots/ workspace
//   - test_take_screenshot writes a request file and gets a response
//   - The captured PNG is non-trivially sized (> 10KB; rules out empty/black)
//   - stop_project cleanly tears down the game
//
// Prereqs (will skip with exit 0 if missing):
//   - $MCP_TEST_PROJECT_PATH points to a Godot project that has the
//     TestController patch (the polling code in tests/harness/test_controller.gd)
//
// This test is INTRUSIVE: it briefly opens a game window on the user's screen.
// It's not part of the default `npm test`. Run with:
//
//   MCP_TEST_PROJECT_PATH=/path/to/game npm run test:screenshot
//
// Runtime: ~15 seconds (8s game boot + 1s screenshot + cleanup).

import { existsSync, statSync, readdirSync, rmSync } from 'fs';
import { join } from 'path';
import { startServer, makeRunner, toolText, isToolError } from './_client.mjs';

const PROJECT = process.env.MCP_TEST_PROJECT_PATH;

if (!PROJECT) {
  console.log('SKIP: set MCP_TEST_PROJECT_PATH to a Godot project with the TestController');
  console.log('      screenshot IPC patch (see tests/harness/test_controller.gd in the parent');
  console.log('      RTS game repo). Example:');
  console.log('      MCP_TEST_PROJECT_PATH=/path/to/game npm run test:screenshot');
  process.exit(0);
}

if (!existsSync(join(PROJECT, 'project.godot'))) {
  console.error(`FAIL: ${PROJECT} is not a Godot project (no project.godot)`);
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = startServer();
const { check, summary } = makeRunner();

async function main() {
  await server.handshake();

  console.log('1) run_project');
  const runRes = await server.call('tools/call', {
    name: 'run_project',
    arguments: { projectPath: PROJECT },
  });
  check('run_project', !isToolError(runRes));

  console.log('2) wait 8s for game boot + first frame');
  for (let i = 0; i < 8; i++) {
    await sleep(1000);
    process.stdout.write('.');
  }
  console.log();

  // Snapshot any pre-existing files in the IPC workspace so we only check our own.
  const ipcDir = join(PROJECT, '.mcp_screenshots');
  const beforeFiles = existsSync(ipcDir) ? readdirSync(ipcDir) : [];

  console.log('3) test_take_screenshot');
  const shotRes = await server.call(
    'tools/call',
    { name: 'test_take_screenshot', arguments: { projectPath: PROJECT, timeout: 10000 } },
    15000
  );
  const text = toolText(shotRes);
  check('test_take_screenshot succeeded', !isToolError(shotRes), text.slice(0, 100));

  // Verify the PNG actually exists and has non-trivial size.
  if (existsSync(ipcDir)) {
    const afterFiles = readdirSync(ipcDir);
    const newFiles = afterFiles.filter((f) => !beforeFiles.includes(f) && f.endsWith('.png'));
    check('PNG written to disk', newFiles.length > 0, `new=${newFiles.join(',')}`);
    for (const f of newFiles) {
      const p = join(ipcDir, f);
      const size = statSync(p).size;
      check(`  ${f} is non-trivially sized`, size > 10000, `${size} bytes`);
    }
    // Optional cleanup: drop our test PNGs so we don't pollute the project tree.
    if (process.env.MCP_KEEP_TEST_PNGS !== '1') {
      for (const f of newFiles) {
        try { rmSync(join(ipcDir, f), { force: true }); } catch {}
      }
    }
  } else {
    check('PNG written to disk', false, 'IPC dir was never created');
  }

  console.log('4) stop_project');
  const stopRes = await server.call('tools/call', { name: 'stop_project', arguments: {} });
  check('stop_project', !isToolError(stopRes));
}

try {
  await main();
} catch (e) {
  console.error('FAIL:', e.message);
  console.error('--- server stderr ---');
  console.error(server.getStderr());
  server.stop();
  process.exit(1);
}

server.stop();
process.exit(summary() ? 0 : 1);
