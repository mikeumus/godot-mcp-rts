# Godot MCP RTS

Extended MCP (Model Context Protocol) server for Godot game engine with **RTS agentic testing capabilities**.

Forked from [Coding-Solo/godot-mcp](https://github.com/Coding-Solo/godot-mcp).

[![](https://badge.mcpx.dev?type=server 'MCP Server')](https://modelcontextprotocol.io/introduction)
[![Made with Godot](https://img.shields.io/badge/Made%20with-Godot-478CBF?style=flat&logo=godot%20engine&logoColor=white)](https://godotengine.org)
[![](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white 'TypeScript')](https://www.typescriptlang.org/)

## What's New in RTS Fork

This fork adds **agentic game testing** capabilities for RTS games:

- **Test Harness Tools** - Validate scenarios, check entity scenes, run controlled tests
- **TestController** - GDScript autoload for in-game unit control and state snapshots
- **Scenario DSL** - Define test flows with players, spawns, and assertions

## Features

### Original Godot MCP Tools
- `launch_editor` - Launch Godot editor for a project
- `run_project` - Run a Godot project and capture output
- `get_debug_output` - Get debug output from running project
- `stop_project` - Stop running project
- `get_godot_version` - Get installed Godot version
- `list_projects` - List Godot projects in a directory
- `get_project_info` - Get project metadata
- `create_scene` - Create new scene files
- `add_node` - Add nodes to scenes
- `load_sprite` - Load sprites into Sprite2D nodes
- `export_mesh_library` - Export scenes as MeshLibrary
- `save_scene` - Save scene changes
- `get_uid` / `update_project_uids` - UID management (Godot 4.4+)

### New Test Harness Tools

| Tool | Description |
|------|-------------|
| `test_get_info` | Get test harness capabilities and project info |
| `test_get_game_state` | Get game state snapshot (autoloads, constants, config) |
| `test_validate_scenario` | Validate test scenario configuration |
| `test_check_entity` | Check if unit/building/resource scenes exist |
| `test_validate_paths` | Validate all entity paths for a race |
| `test_run_scenario` | Run game with test harness mode enabled |

## Installation

```bash
# Clone this repo
git clone https://github.com/mikeumus/godot-mcp-rts.git
cd godot-mcp-rts

# Install and build
npm install
npm run build
```

## Configuration

### Claude Code

Add to your MCP settings (`.claude/settings.json` or global settings):

```json
{
  "mcpServers": {
    "godot": {
      "command": "node",
      "args": ["/path/to/godot-mcp-rts/build/index.js"],
      "env": {
        "GODOT_PATH": "/Applications/Godot.app/Contents/MacOS/Godot"
      }
    }
  }
}
```

### Cline / Cursor

Same configuration format - see original README below for IDE-specific paths.

### Environment Variables

- `GODOT_PATH` - Path to Godot executable (auto-detected if not set)
- `DEBUG` - Set to `true` for debug logging

## Test Harness Usage

### 1. Get Test Info

```
test_get_info(projectPath: "/path/to/game")
```

Returns protocol version, supported operations, and game project info.

### 2. Check Entity Scenes

```
test_check_entity(
  projectPath: "/path/to/game",
  entityType: "worker",
  race: "humans"
)
```

Verifies a unit/building/resource scene exists and returns its properties.

### 3. Validate All Paths

```
test_validate_paths(
  projectPath: "/path/to/game",
  race: "humans"
)
```

Checks that all expected unit/building/resource scenes exist.

### 4. Validate Scenario

```
test_validate_scenario(
  projectPath: "/path/to/game",
  config: {
    players: [
      { id: 0, race: "humans", startingGold: 500 }
    ],
    spawn: [
      { type: "worker", player: 0, position: { x: 0, z: 0 } }
    ]
  }
)
```

Validates a scenario configuration before running it.

### 5. Run Test Scenario

```
test_run_scenario(
  projectPath: "/path/to/game",
  timeout: 30000
)
```

Launches the game with `--test-harness` flag for controlled testing.

## TestController Integration

For full agentic testing with unit control, add the TestController to your Godot project:

### Setup

1. Copy `tests/harness/test_controller.gd` to your project
2. Add as autoload or include in test scenes
3. The controller activates when game runs with `--test-harness` flag

### Capabilities

```gdscript
# Setup scenario
TestController.setup_scenario({
    players: [{ id: 0, race: "humans", startingGold: 500 }],
    spawn: [{ type: "worker", player: 0, position: { x: 0, z: 0 }, alias: "w1" }]
})

# Control units
TestController.command_unit("w1", "move", { target: { x: 50, z: 0 } })
TestController.command_unit("w1", "gather", { target: "gold_mine_01" })

# Get state
var state = TestController.get_game_state()
var unit_state = TestController.get_unit_state("w1")

# Validate
var result = TestController.assert_state([
    { path: "players[0].gold", operator: "gt", value: 0 }
])
```

## Architecture

```
Claude Code → Extended Godot MCP → Test Operations (GDScript) → Game State
     ↑                                      │
     └──────── State Snapshots (JSON) ──────┘
```

## Development

```bash
# Build
npm run build

# Watch mode
npm run watch

# Run MCP inspector
npm run inspector
```

## License

MIT

## Credits

- Original [godot-mcp](https://github.com/Coding-Solo/godot-mcp) by Coding-Solo
- Extended for RTS testing by As Above, So Below team
