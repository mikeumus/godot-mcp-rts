#!/usr/bin/env node
// Smoke test: MCP protocol handshake + tool registration + Godot version check.
//
// What this validates:
//   - The built server starts and speaks JSON-RPC over stdio
//   - SDK 1.x initialize/initialized handshake works
//   - tools/list returns the expected number of tools (29)
//   - All v0.3.0 + test-harness tools are registered
//   - get_godot_version successfully invokes the Godot binary
//
// Prereqs: Godot installed and either on PATH or at GODOT_PATH env var.
// Runtime: ~3 seconds.

import { startServer, makeRunner, toolText } from './_client.mjs';

const EXPECTED_TOOLS = [
  // base
  'launch_editor', 'run_project', 'get_debug_output', 'stop_project',
  'get_godot_version', 'list_projects', 'get_project_info',
  'create_scene', 'add_node', 'load_sprite', 'export_mesh_library', 'save_scene',
  'get_uid', 'update_project_uids',
  // test harness
  'test_get_info', 'test_get_game_state', 'test_validate_scenario',
  'test_check_entity', 'test_validate_paths', 'test_run_scenario', 'test_check_mlx',
  // v0.3.0 scene/script/screenshot
  'get_scene_tree', 'remove_node', 'set_node_property',
  'create_script', 'attach_script', 'list_scripts',
  'take_screenshot', 'test_take_screenshot',
];

const server = startServer();
const { check, summary } = makeRunner();

try {
  console.log('1) initialize handshake');
  await server.handshake();
  check('handshake', true);

  console.log('\n2) tools/list');
  const list = await server.call('tools/list', {});
  const tools = list.result?.tools || [];
  const names = tools.map((t) => t.name);
  check(`tools/list returned ${tools.length} tools`, tools.length === EXPECTED_TOOLS.length, `expected ${EXPECTED_TOOLS.length}`);
  const missing = EXPECTED_TOOLS.filter((t) => !names.includes(t));
  check(`all expected tools present`, missing.length === 0, missing.length ? `missing: ${missing.join(', ')}` : '');
  const extra = names.filter((t) => !EXPECTED_TOOLS.includes(t));
  check(`no unexpected tools`, extra.length === 0, extra.length ? `extra: ${extra.join(', ')}` : '');

  console.log('\n3) get_godot_version');
  const ver = await server.call('tools/call', { name: 'get_godot_version', arguments: {} });
  const text = toolText(ver);
  check('get_godot_version returns text', text.length > 0, text.slice(0, 60));
  check('looks like a Godot 4.x version', /^\d+\.\d+/.test(text), text);
} catch (e) {
  console.error('FAIL:', e.message);
  console.error('--- server stderr ---');
  console.error(server.getStderr());
  server.stop();
  process.exit(1);
}

server.stop();
process.exit(summary() ? 0 : 1);
