# Design

- **D1:** the folder of the config file, because the two belong together and Yeti can be started from anywhere. Not the parent
  folders: a key from a place nobody thinks of is a risk.
- **D2:** the environment wins, so a service or a terminal can always override the file. An empty value counts as not set.
- **D3:** the file never enters `process.env`. It is only a second place for `readKey`, so `PATH`, proxies and the model program
  are not affected.
- **D4:** `bun --no-env-file` stays. Bun would load every variable from every current folder.
- **D5:** a file that exists but cannot be read gives a warning, and Yeti starts. A service can have its keys in the environment
  and a `.env` that only root can read.

Known risk: started in a folder of someone else, without an own key, Yeti would use their key, and their account would see the
requests. The startup output shows where a key came from.

Rejected: a flag for another file (`set -a; . file` does it), and `.env.local` or other variants.

## Messages

| Case | Output |
| --- | --- |
| Startup screen | `Keys      OPENAI_API_KEY, from .env` |
| Plain output, one more line | `Keys from .env: OPENAI_API_KEY` |
| No key, flags | `Set OPENAI_API_KEY to use 'openai/a', in the terminal or in a .env file` |
| No key, config file | `yeti.yaml: models[0] needs OPENAI_API_KEY to be set, in the terminal or in a .env file next to it` |
| `key: ${LAB_KEY}` not set | `yeti.yaml: models[0].key needs LAB_KEY to be set, in the terminal or in a .env file next to it` |
| Cannot be read, warning | `yeti: Cannot read /path/.env (EACCES), so its keys are not used.` |

## Acceptance checks

- **AC1:** each of the four fixed keys and a `${NAME}` key from the file, with flags and with a config file in another folder.
- **AC2:** the environment wins; an empty value does not.
- **AC3:** `PATH` in the file does not change which `llama-server` is found, and the model program gets nothing from the file.
- **AC4:** quotes, comments, `export`, Windows line ends and a BOM.
- **AC5:** no file, a folder, an unreadable file.
- **AC6:** both outputs name only the keys used, and no value appears anywhere.

Review: fresh context, because this touches keys.
