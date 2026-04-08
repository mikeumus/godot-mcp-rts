#!/usr/bin/env -S godot --headless --script
extends SceneTree
## Test operations script for agentic game testing.
## This runs headless and interfaces with the game's TestController for state queries.

var debug_mode := false

func _init():
	var args := OS.get_cmdline_args()
	debug_mode = "--debug-godot" in args

	var script_index := args.find("--script")
	if script_index == -1:
		log_error("Could not find --script argument")
		quit(1)
		return

	var operation_index := script_index + 2
	var params_index := script_index + 3

	if args.size() <= params_index:
		log_error("Usage: godot --headless --path <project> --script test_operations.gd <operation> <json_params>")
		quit(1)
		return

	var operation: String = args[operation_index]
	var params_json: String = args[params_index]

	log_debug("Operation: %s" % operation)
	log_debug("Params: %s" % params_json)

	var json := JSON.new()
	var error := json.parse(params_json)
	if error != OK:
		log_error("Failed to parse JSON: %s" % json.get_error_message())
		quit(1)
		return

	var params: Dictionary = json.get_data()

	# Execute operation
	var result := execute_operation(operation, params)

	# Output result as JSON
	print("TEST_RESULT:" + JSON.stringify(result))

	quit()

func execute_operation(operation: String, params: Dictionary) -> Dictionary:
	match operation:
		"get_game_state":
			return get_game_state_snapshot(params)
		"validate_scenario":
			return validate_scenario(params)
		"check_resources":
			return check_resources(params)
		"validate_unit_paths":
			return validate_unit_paths(params)
		"get_test_info":
			return get_test_info()
		"check_mlx_health":
			return check_mlx_health(params)
		_:
			return {"error": "Unknown operation: %s" % operation}

# =============================================================================
# OPERATIONS
# =============================================================================

func get_test_info() -> Dictionary:
	"""Get info about test harness capabilities."""
	return {
		"protocolVersion": "1.0.0",
		"supportedOperations": [
			"get_game_state",
			"validate_scenario",
			"check_resources",
			"validate_unit_paths",
			"get_test_info",
			"check_mlx_health"
		],
		"gameProject": ProjectSettings.get_setting("application/config/name", "Unknown"),
		"godotVersion": Engine.get_version_info()
	}

func get_game_state_snapshot(params: Dictionary) -> Dictionary:
	"""Get a snapshot of game state by loading and inspecting autoloads."""
	var result := {
		"success": true,
		"snapshot": {}
	}

	# Load GameState script to inspect its structure
	var game_state_path := "res://autoload/game_state.gd"
	if ResourceLoader.exists(game_state_path):
		var game_state_script = load(game_state_path)
		if game_state_script:
			result.snapshot["gameStateFound"] = true
			result.snapshot["hasPlayers"] = true  # GameState has players dict

			# Get constants
			if "STARTING_GOLD" in game_state_script:
				result.snapshot["startingGold"] = game_state_script.STARTING_GOLD
			if "STARTING_LUMBER" in game_state_script:
				result.snapshot["startingLumber"] = game_state_script.STARTING_LUMBER
			if "STARTING_SUPPLY_MAX" in game_state_script:
				result.snapshot["startingSupplyMax"] = game_state_script.STARTING_SUPPLY_MAX

			# Check for Race enum
			if game_state_script.get("Race"):
				result.snapshot["races"] = game_state_script.Race.keys()

			# Check for MatchState enum
			if game_state_script.get("MatchState"):
				result.snapshot["matchStates"] = game_state_script.MatchState.keys()
	else:
		result.snapshot["gameStateFound"] = false

	# Check for other autoloads
	var autoloads := [
		"DisasterService",
		"EventBus",
		"FarmingSystem",
		"DamageSystem",
		"VictorySystem",
		"TradingSystem",
		"PathfindingSystem"
	]

	result.snapshot["availableAutoloads"] = []
	for autoload_name in autoloads:
		var path := "res://autoload/%s.gd" % autoload_name.to_snake_case()
		if ResourceLoader.exists(path):
			result.snapshot["availableAutoloads"].append(autoload_name)

	return result

func validate_scenario(params: Dictionary) -> Dictionary:
	"""Validate that a scenario configuration is valid."""
	var errors: Array = []
	var warnings: Array = []

	var config: Dictionary = params.get("config", {})

	# Validate players
	var players: Array = config.get("players", [])
	if players.is_empty():
		warnings.append("No players defined in scenario")

	var player_ids: Array = []
	for player in players:
		var id: int = player.get("id", -1)
		if id < 0:
			errors.append("Invalid player id: %d" % id)
		elif id in player_ids:
			errors.append("Duplicate player id: %d" % id)
		else:
			player_ids.append(id)

		var race: String = player.get("race", "")
		if race.is_empty():
			warnings.append("Player %d has no race specified, will default to humans" % id)

	# Validate spawns
	var spawns: Array = config.get("spawn", [])
	for spawn in spawns:
		var spawn_type: String = spawn.get("type", "")
		if spawn_type.is_empty():
			errors.append("Spawn entry missing type")
			continue

		# Validate unit scene exists
		var scene_path := _get_entity_scene_path(spawn_type, "humans")
		if not scene_path.is_empty() and not ResourceLoader.exists(scene_path):
			warnings.append("Scene not found for type '%s': %s" % [spawn_type, scene_path])

		# Check for required position
		if not spawn.has("position"):
			warnings.append("Spawn '%s' has no position, will use origin" % spawn_type)

	return {
		"valid": errors.is_empty(),
		"errors": errors,
		"warnings": warnings
	}

func check_resources(params: Dictionary) -> Dictionary:
	"""Check if unit/building/resource scenes exist."""
	var entity_type: String = params.get("entityType", "")
	var race: String = params.get("race", "humans")

	var scene_path := _get_entity_scene_path(entity_type, race)

	if scene_path.is_empty():
		return {
			"exists": false,
			"error": "Unknown entity type: %s" % entity_type
		}

	var exists := ResourceLoader.exists(scene_path)

	var result := {
		"entityType": entity_type,
		"race": race,
		"scenePath": scene_path,
		"exists": exists
	}

	# If exists, try to get more info
	if exists:
		var scene: PackedScene = load(scene_path)
		if scene:
			result["canInstantiate"] = true
			var instance = scene.instantiate()
			if instance:
				# Get script info
				if instance.get_script():
					result["hasScript"] = true
					result["scriptPath"] = instance.get_script().resource_path

				# Check for common properties
				var properties := []
				for prop in ["health", "max_health", "owner_id", "unit_type", "building_type"]:
					if prop in instance:
						properties.append(prop)
				result["properties"] = properties

				instance.free()
		else:
			result["canInstantiate"] = false

	return result

func validate_unit_paths(params: Dictionary) -> Dictionary:
	"""Validate that all unit/building paths for a race exist."""
	var race: String = params.get("race", "humans")

	# Actual unit types per race (based on project structure)
	var race_units := {
		"humans": ["female_peasant", "human_child"],
		"high_elves": ["elf_child"],
		"orcs": ["orc_child"],
		"demigods": ["gaia_earth_demigod", "noxia_plague_demigod"]
	}

	# Actual building types per race
	var race_buildings := {
		"humans": ["lumber_yard"],
		"high_elves": [],
		"orcs": [],
		"demigods": []
	}

	# Stockpiles (not race-specific)
	var stockpile_types := ["lumber_pallet", "treasure_chest"]

	var unit_types: Array = race_units.get(race, [])
	var building_types: Array = race_buildings.get(race, [])

	var results := {
		"race": race,
		"units": {},
		"buildings": {},
		"stockpiles": {}
	}

	for unit_type in unit_types:
		var path := "res://races/%s/units/%s.tscn" % [race, unit_type]
		results.units[unit_type] = {
			"path": path,
			"exists": ResourceLoader.exists(path)
		}

	for building_type in building_types:
		var path := "res://races/%s/structures/%s.tscn" % [race, building_type]
		results.buildings[building_type] = {
			"path": path,
			"exists": ResourceLoader.exists(path)
		}

	for stockpile_type in stockpile_types:
		var path := "res://entities/stockpiles/%s.tscn" % stockpile_type
		results.stockpiles[stockpile_type] = {
			"path": path,
			"exists": ResourceLoader.exists(path)
		}

	# Summary
	var missing := []
	for category in [results.units, results.buildings, results.stockpiles]:
		for entity_type in category:
			if not category[entity_type].exists:
				missing.append(category[entity_type].path)

	results["allValid"] = missing.is_empty()
	results["missing"] = missing

	return results

func check_mlx_health(_params: Dictionary) -> Dictionary:
	"""Get platform info for MLX compatibility (Apple Silicon detection).
	Note: actual HTTP health check is done in Node.js — headless GDScript
	exits before async HTTP callbacks fire."""
	var os_name: String = OS.get_name()
	var is_apple_silicon: bool = os_name == "macOS" and OS.has_feature("arm64")
	var processor_name: String = OS.get_processor_name()
	var processor_count: int = OS.get_processor_count()

	return {
		"platform": os_name,
		"is_apple_silicon": is_apple_silicon,
		"processor_name": processor_name,
		"processor_count": processor_count,
	}

# =============================================================================
# HELPERS
# =============================================================================

func _get_entity_scene_path(entity_type: String, race: String) -> String:
	var type_lower := entity_type.to_lower()

	# Unit type mappings - maps generic names to actual scene names per race
	var unit_mappings := {
		"humans": {
			"worker": "female_peasant",
			"peasant": "female_peasant",
			"female_peasant": "female_peasant",
			"child": "human_child",
			"human_child": "human_child"
		},
		"high_elves": {
			"child": "elf_child",
			"elf_child": "elf_child"
		},
		"orcs": {
			"child": "orc_child",
			"orc_child": "orc_child"
		},
		"demigods": {
			"gaia": "gaia_earth_demigod",
			"gaia_earth_demigod": "gaia_earth_demigod",
			"noxia": "noxia_plague_demigod",
			"noxia_plague_demigod": "noxia_plague_demigod"
		}
	}

	# Check if it's a unit
	if race in unit_mappings and type_lower in unit_mappings[race]:
		var scene_name: String = unit_mappings[race][type_lower]
		return "res://races/%s/units/%s.tscn" % [race, scene_name]

	# Building type mappings
	var building_mappings := {
		"humans": {
			"lumber_yard": "lumber_yard",
			"lumber_mill": "lumber_yard"  # Alias
		}
	}

	if race in building_mappings and type_lower in building_mappings[race]:
		var scene_name: String = building_mappings[race][type_lower]
		return "res://races/%s/structures/%s.tscn" % [race, scene_name]

	# Stockpiles/Resources (not race-specific)
	var stockpile_mappings := {
		"lumber_pallet": "lumber_pallet",
		"lumber": "lumber_pallet",
		"treasure_chest": "treasure_chest",
		"gold": "treasure_chest",
		"gold_chest": "treasure_chest"
	}

	if type_lower in stockpile_mappings:
		return "res://entities/stockpiles/%s.tscn" % stockpile_mappings[type_lower]

	# Fallback: try direct path construction for unknown types
	# This allows testing entities that may be added later
	var possible_paths := [
		"res://races/%s/units/%s.tscn" % [race, type_lower],
		"res://races/%s/structures/%s.tscn" % [race, type_lower],
		"res://entities/resources/%s.tscn" % type_lower,
		"res://entities/stockpiles/%s.tscn" % type_lower
	]

	for path in possible_paths:
		if ResourceLoader.exists(path):
			return path

	return ""

func log_debug(message: String) -> void:
	if debug_mode:
		print("[DEBUG] %s" % message)

func log_info(message: String) -> void:
	print("[INFO] %s" % message)

func log_error(message: String) -> void:
	printerr("[ERROR] %s" % message)
