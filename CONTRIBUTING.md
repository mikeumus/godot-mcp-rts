# Contributing to Godot MCP RTS

Thank you for considering contributing! This document outlines the process for contributing to the project.

## Code of Conduct

By participating in this project, you agree to maintain a respectful and inclusive environment for everyone.

## How Can I Contribute?

### Reporting Bugs

- Check if the bug has already been reported in the Issues section
- Use the bug report template if available
- Include detailed steps to reproduce the bug
- Include any relevant logs or screenshots
- Specify your environment (OS, Godot version, etc.)

### Suggesting Enhancements

- Check if the enhancement has already been suggested in the Issues section
- Use the feature request template if available
- Clearly describe the enhancement and its benefits
- Consider how the enhancement fits into the project's scope

### Pull Requests

1. Fork the repository
2. Create a new branch for your feature or bugfix (`git checkout -b feature/amazing-feature`)
3. Make your changes
4. Run tests if available
5. Commit your changes with clear commit messages
6. Push to your branch (`git push origin feature/amazing-feature`)
7. Open a Pull Request

## Development Process

### Setting Up the Development Environment

1. Clone the repository
2. Install dependencies with `npm install`
3. Build the project with `npm run build`
4. For development with auto-rebuild, use `npm run watch`

### Project Structure

```
godot-mcp-rts/
├── src/
│   ├── index.ts                  # MCP server, tool definitions, handlers
│   └── scripts/
│       ├── godot_operations.gd   # Headless GDScript dispatcher (file ops)
│       └── test_operations.gd    # Headless GDScript dispatcher (test harness)
├── tests/
│   └── e2e/                      # End-to-end test suite (see tests/e2e/README.md)
│       ├── _client.mjs           # JSON-RPC stdio client + tiny test runner
│       ├── smoke.mjs             # Protocol + tool registration check
│       ├── mutations.mjs         # All scene/script tools, 20 assertions
│       ├── screenshot.mjs        # Live game capture via TestController IPC
│       └── README.md
├── scripts/
│   └── build.js                  # Post-tsc copy of .gd files into build/
├── build/                        # Compiled JS + copied scripts (gitignored)
├── LICENSE                       # MIT License
├── README.md
├── CONTRIBUTING.md
├── package.json
└── tsconfig.json
```

### Code Style

- Follow the existing code style in the project
- Use TypeScript for type safety
- Include JSDoc comments for all functions and classes
- Write clear and descriptive variable and function names
- Use meaningful interfaces for complex objects
- Handle errors gracefully with detailed error messages

### Debugging

For debugging the MCP server:

1. Set the `DEBUG` environment variable to `true`
2. Use the MCP Inspector for interactive debugging:
   ```bash
   npm run inspector
   ```
3. Check the logs for detailed information about what's happening

### Adding New Tools

When adding new tools to the MCP server:

1. Define the tool in the `ListToolsRequestSchema` handler in `src/index.ts`
2. Add a `case` to the `CallToolRequestSchema` handler dispatching to your handler method
3. Implement the handler method, using `preflightProject()` for any project/scene validation boilerplate
4. If your tool needs to talk to Godot, add a corresponding GDScript operation to `src/scripts/godot_operations.gd` and a `match` arm in its dispatcher
5. If your tool returns structured data, emit a stdout marker like `MY_RESULT:<json>` from GDScript and use `parseMarker()` on the Node side
6. Update `parameterMappings` in `src/index.ts` if you add new snake_case ↔ camelCase parameter names
7. Add an end-to-end test to `tests/e2e/mutations.mjs` (or a new file) and verify it passes
8. Update `README.md`'s tool reference table and add a usage example
9. Run `npm test` to confirm nothing regressed

Example:

```typescript
// In setupToolHandlers
{
  name: 'your_new_tool',
  description: 'Description of what your tool does',
  inputSchema: {
    type: 'object',
    properties: {
      param1: {
        type: 'string',
        description: 'Description of parameter 1',
      },
    },
    required: ['param1'],
  },
}

// Add handler method
private async handleYourNewTool(args: any) {
  // Validate input
  if (!args.param1) {
    return this.createErrorResponse(
      'Parameter 1 is required',
      ['Provide a valid value for parameter 1']
    );
  }

  try {
    // Implement tool functionality
    // ...

    return {
      content: [
        {
          type: 'text',
          text: 'Result of your tool',
        },
      ],
    };
  } catch (error: any) {
    return this.createErrorResponse(
      `Failed to execute tool: ${error?.message || 'Unknown error'}`,
      [
        'Possible solution 1',
        'Possible solution 2'
      ]
    );
  }
}
```

### Cross-Platform Compatibility

When making changes, ensure they work across different platforms:

- Use path utilities from Node.js (`path.join`, etc.) instead of hardcoded path separators
- Test on different operating systems if possible
- Consider different Godot installation locations
- Use environment variables for configuration

## Testing

This project has an end-to-end test suite that exercises the built server
against a real Godot binary. There are no unit tests — verifying that real
`godot --headless --script` invocations round-trip correctly is the highest-
value testing for this server.

```bash
npm run build         # build first

npm test              # smoke + mutations (~35s, no game window)
npm run test:smoke    # ~3s   protocol handshake + tool registration
npm run test:mutations # ~30s every scene/script tool against a sandbox project
npm run test:screenshot # ~15s INTRUSIVE: opens a game window, opt-in
```

The screenshot test is opt-in:

```bash
MCP_TEST_PROJECT_PATH=/path/to/godot/game npm run test:screenshot
```

See [`tests/e2e/README.md`](tests/e2e/README.md) for the full test
breakdown and instructions on how to add a new test.

When submitting a PR:
- Run `npm test` and confirm it passes
- If you added a new tool, add an assertion to `tests/e2e/mutations.mjs`
  (or a new test file) that exercises it
- Test on different platforms if possible
- Test with different Godot versions

## Documentation

- Keep README.md up to date with new features
- Document all tools and their parameters
- Include examples for new functionality
- Update the troubleshooting section with common issues

## Questions?

If you have any questions about contributing, feel free to open an issue for discussion.

Thank you for your contributions!
