# End-to-end tests

These scripts spawn the built MCP server (`build/index.js`) as a subprocess
and exchange JSON-RPC over stdio against a real Godot binary. There are no
unit tests in this codebase — the value of testing this server lives almost
entirely in verifying that real `godot --headless --script` invocations
round-trip correctly, so e2e is the natural shape.

## Prerequisites

1. **Build first**: `npm run build`
2. **Godot installed**: either `godot` on `PATH`, or set `GODOT_PATH` to the
   binary (e.g. `/Applications/Godot_mono.app/Contents/MacOS/Godot`).

## Running the tests

```bash
# Default: runs the safe tests (no game window opened)
npm test

# Individual tests
npm run test:smoke         # ~3s   protocol + tool registration only
npm run test:mutations     # ~30s  every scene/script tool against a sandbox project
npm run test:screenshot    # ~15s  INTRUSIVE: opens a game window, opt-in
```

## What each test covers

### `smoke.mjs`

Validates the MCP plumbing without doing any real Godot work beyond a version
check. Asserts:

- The SDK 1.x `initialize` / `notifications/initialized` handshake succeeds
- `tools/list` returns exactly the 29 expected tools (no missing, no extras)
- `get_godot_version` returns a parseable Godot version string

Use this as the first thing you run after any change to `src/index.ts` or
the SDK.

### `mutations.mjs`

Spins up a throwaway Godot project at `$MCP_SANDBOX_DIR` (default
`/tmp/mcp_sandbox_project`), then runs a 12-step / 20-assertion test that
exercises every mutation tool added in v0.3.0:

1. `create_scene` (Node3D root)
2. `add_node` Sprite3D
3. `add_node` MeshInstance3D
4. `get_scene_tree` returns 2 children with the right names
5. `create_script` writes a `.gd` file with the right `extends` template
6. `attach_script`
7. `get_scene_tree` confirms the script is attached
8. `set_node_property` `visible=false`
9. `get_scene_tree(includeProperties=true)` confirms the property round-tripped
10. `list_scripts` finds exactly the script we created
11. `remove_node`
12. `get_scene_tree` confirms exactly 1 child remains

This also incidentally exercises the `preflightProject()` retrofit on
`handleCreateScene`, `handleAddNode`, `handleLoadSprite`,
`handleExportMeshLibrary`, `handleSaveScene`, and `handleGetProjectInfo` —
if any of those regress, this test fails.

The sandbox is created and destroyed by the script. Safe to run in CI.

### `screenshot.mjs`

End-to-end test for `test_take_screenshot` against a live game process.

Briefly opens a Godot game window — **not part of `npm test`** — and is
gated behind the `MCP_TEST_PROJECT_PATH` env var:

```bash
MCP_TEST_PROJECT_PATH=/path/to/your/godot/game npm run test:screenshot
```

If `MCP_TEST_PROJECT_PATH` is unset, the test prints SKIP and exits 0.

Validates:
- `run_project` launches the game
- After 8s of boot, `test_take_screenshot` writes a request file and gets a
  response within the 10s timeout
- A non-trivially-sized PNG (>10KB) lands in `$MCP_TEST_PROJECT_PATH/.mcp_screenshots/`
- `stop_project` cleanly shuts the game down

**Requires** the target project to have the TestController screenshot IPC
patch (the polling code in `_process()` of
`tests/harness/test_controller.gd`). Without that, the screenshot request
will sit in `.mcp_screenshots/request.json` forever and the test will time
out.

The captured PNGs are deleted after the test passes. Set
`MCP_KEEP_TEST_PNGS=1` to keep them for inspection.

## Adding a new test

Use `_client.mjs` for the JSON-RPC plumbing:

```js
import { startServer, makeRunner, toolText, isToolError } from './_client.mjs';

const server = startServer();
const { check, summary } = makeRunner();

await server.handshake();
const res = await server.call('tools/call', {
  name: 'your_tool',
  arguments: { /* ... */ },
});
check('your_tool succeeded', !isToolError(res), toolText(res));

server.stop();
process.exit(summary() ? 0 : 1);
```
