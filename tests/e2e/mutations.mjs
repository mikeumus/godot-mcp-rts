#!/usr/bin/env node
// Mutation tools end-to-end test against a sandbox Godot project.
//
// What this validates (12 steps, 20 assertions):
//   - create_scene (writes a .tscn to disk)
//   - add_node (twice) and get_scene_tree round-trip
//   - create_script (writes a .gd file with the right template)
//   - attach_script visible in get_scene_tree
//   - set_node_property + get_scene_tree(includeProperties=true) round-trip
//   - list_scripts finds the created script
//   - remove_node shrinks the tree by exactly 1 child
//   - The preflightProject() retrofit (every retrofitted handler is exercised)
//
// Sandbox: ephemeral Godot project at $MCP_SANDBOX_DIR (default /tmp/mcp_sandbox_project).
// The sandbox is created and destroyed by this script. Safe to run in CI.
// Runtime: ~30 seconds (each operation forks Godot --headless --script).

import { mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'fs';
import { join } from 'path';
import { startServer, makeRunner, toolText, isToolError } from './_client.mjs';

const SANDBOX = process.env.MCP_SANDBOX_DIR || '/tmp/mcp_sandbox_project';

function setupSandbox() {
  if (existsSync(SANDBOX)) rmSync(SANDBOX, { recursive: true, force: true });
  mkdirSync(SANDBOX, { recursive: true });
  writeFileSync(
    join(SANDBOX, 'project.godot'),
    [
      '; mcp sandbox project',
      '',
      'config_version=5',
      '',
      '[application]',
      '',
      'config/name="MCP Sandbox"',
      'config/features=PackedStringArray("4.4")',
      '',
    ].join('\n')
  );
}

function teardownSandbox() {
  if (existsSync(SANDBOX)) rmSync(SANDBOX, { recursive: true, force: true });
}

setupSandbox();
const server = startServer();
const { check, summary } = makeRunner();

try {
  await server.handshake();

  console.log('1) create_scene  test_scene.tscn (Node3D root)');
  const r1 = await server.call('tools/call', {
    name: 'create_scene',
    arguments: { projectPath: SANDBOX, scenePath: 'test_scene.tscn', rootNodeType: 'Node3D' },
  });
  check('create_scene', !isToolError(r1));
  check('  scene file on disk', existsSync(join(SANDBOX, 'test_scene.tscn')));

  console.log('\n2) add_node Sprite3D');
  const r2 = await server.call('tools/call', {
    name: 'add_node',
    arguments: { projectPath: SANDBOX, scenePath: 'test_scene.tscn', nodeType: 'Sprite3D', nodeName: 'MySprite' },
  });
  check('add_node Sprite3D', !isToolError(r2));

  console.log('\n3) add_node MeshInstance3D');
  const r3 = await server.call('tools/call', {
    name: 'add_node',
    arguments: { projectPath: SANDBOX, scenePath: 'test_scene.tscn', nodeType: 'MeshInstance3D', nodeName: 'MyMesh' },
  });
  check('add_node MeshInstance3D', !isToolError(r3));

  console.log('\n4) get_scene_tree shows 2 children');
  const r4 = await server.call('tools/call', {
    name: 'get_scene_tree',
    arguments: { projectPath: SANDBOX, scenePath: 'test_scene.tscn' },
  });
  let tree = null;
  try { tree = JSON.parse(toolText(r4)); } catch {}
  check('get_scene_tree parses', tree !== null);
  if (tree) {
    check('  root is Node3D', tree.type === 'Node3D', `type=${tree.type}`);
    check('  has 2 children', tree.children?.length === 2, `count=${tree.children?.length}`);
    const names = (tree.children || []).map((c) => c.name).sort();
    check('  child names match', JSON.stringify(names) === '["MyMesh","MySprite"]', JSON.stringify(names));
  }

  console.log('\n5) create_script  scripts/hello.gd');
  const r5 = await server.call('tools/call', {
    name: 'create_script',
    arguments: { projectPath: SANDBOX, scriptPath: 'scripts/hello.gd', extendsClass: 'Node3D' },
  });
  check('create_script', !isToolError(r5));
  const scriptPath = join(SANDBOX, 'scripts', 'hello.gd');
  check('  script file on disk', existsSync(scriptPath));
  if (existsSync(scriptPath)) {
    const body = readFileSync(scriptPath, 'utf-8');
    check('  contains "extends Node3D"', body.includes('extends Node3D'));
  }

  console.log('\n6) attach_script to MySprite');
  const r6 = await server.call('tools/call', {
    name: 'attach_script',
    arguments: { projectPath: SANDBOX, scenePath: 'test_scene.tscn', nodePath: 'MySprite', scriptPath: 'scripts/hello.gd' },
  });
  check('attach_script', !isToolError(r6));

  console.log('\n7) get_scene_tree confirms script attached');
  const r7 = await server.call('tools/call', {
    name: 'get_scene_tree',
    arguments: { projectPath: SANDBOX, scenePath: 'test_scene.tscn' },
  });
  try {
    const t = JSON.parse(toolText(r7));
    const sprite = (t.children || []).find((c) => c.name === 'MySprite');
    check('  MySprite has script set', sprite?.script === 'res://scripts/hello.gd', `script=${sprite?.script}`);
  } catch (e) {
    check('  parse', false, e.message);
  }

  console.log('\n8) set_node_property MySprite.visible=false');
  const r8 = await server.call('tools/call', {
    name: 'set_node_property',
    arguments: {
      projectPath: SANDBOX,
      scenePath: 'test_scene.tscn',
      nodePath: 'MySprite',
      properties: { visible: false },
    },
  });
  check('set_node_property', !isToolError(r8));

  console.log('\n9) get_scene_tree(includeProperties=true) confirms visible=false');
  const r9 = await server.call('tools/call', {
    name: 'get_scene_tree',
    arguments: { projectPath: SANDBOX, scenePath: 'test_scene.tscn', includeProperties: true },
  });
  try {
    const t = JSON.parse(toolText(r9));
    const sprite = (t.children || []).find((c) => c.name === 'MySprite');
    check('  visible property is false', sprite?.properties?.visible === false, `visible=${sprite?.properties?.visible}`);
  } catch (e) {
    check('  parse', false, e.message);
  }

  console.log('\n10) list_scripts finds hello.gd');
  const r10 = await server.call('tools/call', {
    name: 'list_scripts',
    arguments: { projectPath: SANDBOX },
  });
  try {
    const t = JSON.parse(toolText(r10));
    check('list_scripts count=1', t.count === 1, `count=${t.count}`);
    check('  finds hello.gd', t.scripts?.[0]?.endsWith('/hello.gd'), t.scripts?.[0]);
  } catch (e) {
    check('  parse', false, e.message);
  }

  console.log('\n11) remove_node MyMesh');
  const r11 = await server.call('tools/call', {
    name: 'remove_node',
    arguments: { projectPath: SANDBOX, scenePath: 'test_scene.tscn', nodePath: 'MyMesh' },
  });
  check('remove_node', !isToolError(r11));

  console.log('\n12) get_scene_tree confirms 1 child remains');
  const r12 = await server.call('tools/call', {
    name: 'get_scene_tree',
    arguments: { projectPath: SANDBOX, scenePath: 'test_scene.tscn' },
  });
  try {
    const t = JSON.parse(toolText(r12));
    check('  1 child after removal', t.children?.length === 1, `count=${t.children?.length}`);
    check('  remaining is MySprite', t.children?.[0]?.name === 'MySprite');
  } catch (e) {
    check('  parse', false, e.message);
  }

  // ---------------------------------------------------------------------------
  // SECURITY: path traversal rejection tests
  // Verify that the validatePaths() helper rejects ".." in user-supplied path
  // arguments across every new v0.3.0 handler. These should all return isError.
  // ---------------------------------------------------------------------------
  console.log('\n13) SECURITY: path traversal in scenePath is rejected');
  const sec1 = await server.call('tools/call', {
    name: 'get_scene_tree',
    arguments: { projectPath: SANDBOX, scenePath: '../../../etc/passwd' },
  });
  check('get_scene_tree rejects ..', isToolError(sec1), toolText(sec1).slice(0, 80));

  console.log('\n14) SECURITY: path traversal in scriptPath is rejected');
  const sec2 = await server.call('tools/call', {
    name: 'create_script',
    arguments: { projectPath: SANDBOX, scriptPath: '../../../tmp/evil.gd' },
  });
  check('create_script rejects ..', isToolError(sec2), toolText(sec2).slice(0, 80));

  console.log('\n15) SECURITY: path traversal in attach_script.scriptPath is rejected');
  const sec3 = await server.call('tools/call', {
    name: 'attach_script',
    arguments: {
      projectPath: SANDBOX,
      scenePath: 'test_scene.tscn',
      nodePath: 'MySprite',
      scriptPath: '../../../etc/passwd',
    },
  });
  check('attach_script rejects ..', isToolError(sec3), toolText(sec3).slice(0, 80));

  console.log('\n16) SECURITY: path traversal in remove_node.scenePath is rejected');
  const sec4 = await server.call('tools/call', {
    name: 'remove_node',
    arguments: { projectPath: SANDBOX, scenePath: '../../../etc/passwd', nodePath: 'X' },
  });
  check('remove_node rejects ..', isToolError(sec4), toolText(sec4).slice(0, 80));

  console.log('\n17) SECURITY: path traversal in set_node_property.scenePath is rejected');
  const sec5 = await server.call('tools/call', {
    name: 'set_node_property',
    arguments: {
      projectPath: SANDBOX,
      scenePath: '../../../etc/passwd',
      nodePath: 'X',
      properties: { visible: false },
    },
  });
  check('set_node_property rejects ..', isToolError(sec5), toolText(sec5).slice(0, 80));

  console.log('\n18) SECURITY: path traversal in list_scripts.directory is rejected');
  const sec6 = await server.call('tools/call', {
    name: 'list_scripts',
    arguments: { projectPath: SANDBOX, directory: '../../../etc' },
  });
  check('list_scripts rejects ..', isToolError(sec6), toolText(sec6).slice(0, 80));

  console.log('\n19) SECURITY: path traversal in take_screenshot.outputPath is rejected');
  const sec7 = await server.call('tools/call', {
    name: 'take_screenshot',
    arguments: {
      projectPath: SANDBOX,
      scenePath: 'test_scene.tscn',
      outputPath: '../../../tmp/evil.png',
    },
  });
  check('take_screenshot rejects ..', isToolError(sec7), toolText(sec7).slice(0, 80));

  console.log('\n20) SECURITY: nodePath is NOT rejected for ".." (legitimate Godot syntax)');
  // Sanity check the inverse: nodePath uses ".." as Godot's parent-node syntax,
  // so it must NOT be filtered. This regression-tests that we didn't over-validate.
  // We use a non-existent parent path that should fail at the Godot level (not at
  // the validation layer), proving validation let it through.
  const sec8 = await server.call('tools/call', {
    name: 'remove_node',
    arguments: { projectPath: SANDBOX, scenePath: 'test_scene.tscn', nodePath: 'NonExistent/../Other' },
  });
  // This should fail because the node doesn't exist, but the FAILURE message
  // should NOT be the validation error. We accept either an error or success here
  // — the only thing we're proving is that validation didn't synthesize a "..
  // not allowed" rejection.
  const sec8text = toolText(sec8);
  const wasRejectedByValidation = sec8text.includes('"..') || sec8text.includes('traversal');
  check('nodePath ".." not blocked by path validator', !wasRejectedByValidation, sec8text.slice(0, 80));
} catch (e) {
  console.error('FAIL:', e.message);
  console.error('--- server stderr ---');
  console.error(server.getStderr());
  server.stop();
  teardownSandbox();
  process.exit(1);
}

server.stop();
teardownSandbox();
process.exit(summary() ? 0 : 1);
