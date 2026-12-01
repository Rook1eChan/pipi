# pipi

A terminal coding agent for reading, editing, and running code.

pipi runs in your terminal, streams model responses, executes tools, and keeps session history you can resume, branch, or compact. It provides an interactive TUI as well as print, JSON, and RPC modes.

pipi is inspired by pi. It started as an independent, from-scratch implementation using pi 0.85 as a reference, and is now maintained as its own coding agent.

## Features

- Interactive TUI with fullscreen and regular layouts, slash commands, model and thinking-level switching.
- Tools for reading, writing, editing, searching, and running commands.
- Sessions with resume, fork, clone, import/export, and display names.
- Context management with compaction, branch summaries, project instructions, skills, and prompt templates.
- Extensions for commands, tools, widgets, and custom rendering.
- Provider support for DeepSeek, OpenAI, Anthropic, and OpenAI-compatible endpoints.

## Requirements

Node.js >= 22.19.0.

## Build and run

```bash
npm ci --ignore-scripts
npm run build
node packages/harness/dist/bundle/cli.js
```

To run it as a global command:

```bash
npm link -w @pipi/harness
pipi
```

## Usage

```bash
pipi                                      # interactive mode
pipi -p "explain this repository"         # one-shot prompt
pipi --model deepseek/deepseek-v4-flash   # choose a model
pipi --session <path>                     # open an existing session
pipi --list-models                        # show available models
```

Configure provider credentials with `/login` in interactive mode, or through the provider's environment variables.

## Documentation

- Build, release, checks, and evals: [docs/RELEASE.md](docs/RELEASE.md)
- Archived course material: [docs/lecture/](docs/lecture/)

## Development

Development rules are in [AGENTS.md](AGENTS.md). Run targeted checks for changed packages; full checks run in GitHub Actions.
