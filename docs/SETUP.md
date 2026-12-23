# Set up a computer for development

Works for a person, and for a coding assistant such as Claude Code. With an assistant, open it in the cloned folder and say: **"Set up this computer by following docs/SETUP.md."**

## 1. Get the code

```sh
git clone https://github.com/bravemaster3/MindRoads.git
cd MindRoads
```

Choose a folder that OneDrive, Dropbox or similar does not sync. If you must use one, set `CARGO_TARGET_DIR` to a folder outside it.

## 2. Install the tools

You need Git, Node 24, pnpm 12, Rust (stable) and the system packages for Tauri. Open a new terminal after installing, so it finds them.

**Windows** (PowerShell)

```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.24 -e
winget install --id Rustlang.Rustup -e
winget install --id Microsoft.VisualStudio.BuildTools -e --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

The last one is several gigabytes and asks for administrator rights. WebView2 is already part of Windows 11.

**macOS**

```sh
xcode-select --install
curl --proto '=https' --tlsv1.2 https://sh.rustup.rs -sSf | sh
```

Get Node 24 from [nodejs.org](https://nodejs.org).

**Linux** (Debian or Ubuntu, others are in the [Tauri guide](https://v2.tauri.app/start/prerequisites/))

```sh
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
curl --proto '=https' --tlsv1.2 https://sh.rustup.rs -sSf | sh
```

Get Node 24 from [nodejs.org](https://nodejs.org).

**All systems:** install pnpm with the version named in `package.json`:

```sh
npm install -g pnpm@12.30.1
```

## 3. Install the project and check

```sh
pnpm install
pnpm exec playwright install chromium
pnpm check:setup
```

`check:setup` lists what is missing and how to get it. It installs nothing. Before pnpm works, run it as `node scripts/check-setup.mjs`.

Then make sure everything passes:

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm app
```

The first `pnpm app` takes several minutes, because Rust compiles everything once.

## 4. A local model (only for work on the writer)

```sh
pnpm get:models               # lists the models and their sizes
pnpm get:models qwen3.5-4b    # downloads llama-server and one model
```

Files go to the data folder of the app, or to `MINDROADS_RUNTIME_DIR` if you set it. Keep about 6 GB of memory free to run one. There is no llama.cpp program for Macs with Intel processors.

## Notes for coding assistants

- Run `node scripts/check-setup.mjs` first, and install only what it reports as missing.
- Ask before you install system software, use administrator rights or download a model.
- No keys, accounts or `.env` files are needed.
- When setup is done, read [STATUS.md](STATUS.md) to see what to work on.
