# Crown Council · 王冠议会

**[简体中文](README.zh-CN.md)** · English · [Player guide (中文)](docs/单机版使用说明.md) · [Build and release notes (中文)](docs/发布检查.md)

Chair a council in **Total War: WARHAMMER III**. Ask your treasurer whether the capital can afford an upgrade, hear the opposition, then approve a proposal and follow the result back in the game.

`wh3-crown-council` pairs a single-player Lua mod with a local web app. The interface and example orders are in Simplified Chinese. This is an unofficial Windows x64 beta, developed with the Steam edition of WH3 9.0.6.

![The Empire council in the built-in gallery, showing its officers, portraits and secretary’s role](docs/atlas.png)

*The gallery includes 25 races and a separate profile for rogue armies. This preview uses the built-in roster.*

## Your first council

1. Open the council and check the faction, turn and connection status. Try the demo first or use a separate single-player save.
2. Select the treasurer and another adviser. Try **只讨论，比较留钱与扩建首都的利弊** to debate saving money versus expanding the capital. Use @mentions, a private chat or turn-by-turn debate.
3. In a connected campaign, open **行政院** and choose an available project. Check the settlement, price, duration and population cost. Approve, reject or send it back for revision.
4. Check the game's response in the campaign record. If the outcome is unclear, check in-game before submitting another order.

| Area | What you can do |
| --- | --- |
| Council | Set up departments, appoint officials and choose how much detail to model at the central, province and settlement levels. Roles, budgets and memories belong to the companion. |
| Campaign | Review supported construction, camp, taxation and research orders. Delegate selected approvals with spending limits. End turns and follow results on the active campaign branch. |
| Battle | Assign selected units to an adjutant, issue orders in chat and take back control. Local logic and the game's controllers handle movement between messages. |
| Chronicle | Revisit meetings, appointments and battle reports by campaign. Save snapshots support review and planning. Live orders require the matching single-player session. |

Some actions change the game view. Recruitment and certain edict actions require explicit permission to use or change the active panel. Loading a save or ending a turn changes the game state. Save progress in WH3 as usual.

## Build and install

Use a writable folder on Windows x64, Git, Node.js 24.12 or newer with npm, and the .NET Framework 4 C# compiler. The tested Node.js version is 26.12.1. Install Node.js in its standard Windows location so the source installer can find it. Install the game separately and close it before updating the mod.

```powershell
git clone https://github.com/VenBls/wh3-crown-council.git
cd wh3-crown-council
npm ci
npm run build
.\artifacts\CouncilSetup.exe
```

1. Select the game directory containing `Warhammer3.exe` and `data`, then click **安装 / 更新** (Install / Update). Keep the checkout in place.
2. Enable **Crown_council_v1.Pack** in the official launcher's Mod Manager and launch once from there. If a save needs other mods, keep its original loadout. The companion's quick launch loads only Crown Council.
3. Click **王冠议会** in the game menu or campaign, or **战术厅** during battle. The local companion opens in your browser at [127.0.0.1:37831](http://127.0.0.1:37831/).
4. To try the web app without installing the mod, run `npm run local:start` after building and open the same address. Stop it with `npm run local:stop`. Closing the tab alone leaves the service running.

Disable the mod in Mod Manager and restart the game to pause integration. Use **移除组件** in the installer to remove the registered game components. Back up your data before moving or replacing the checkout.

## Models and privacy

- Start offline, use an already signed-in local Codex CLI, or configure an OpenAI or compatible API in the app. Online requests send relevant messages and game context to your chosen provider. Usage limits and charges depend on that provider. Sequential debates can make multiple requests.
- API keys entered in the app stay in companion process memory. Never put credentials in the mod, source files or issue reports.
- Keep `.local/` private. It holds personal records, conversations, portraits and logs. **`.ccarchive` backups are unencrypted** and include private conversations. Back up game saves and replays separately. Import a trusted backup into a new installation before starting its companion for the first time.
- This is a local single-player tool. Keep its loopback service off the public internet. Check screenshots and logs for personal data before sharing.

## Development

| Command | Purpose |
| --- | --- |
| `npm run verify` | Build, run unit tests and exercise the companion with simulated game messages. Browser tests require Chrome or `CHROME_PATH`. |
| `node server/mcp.ts` | Start the optional MCP server alongside the companion. It can read briefings and submit proposals. Approvals stay in the app. |
| `npm run workshop` | Build a candidate game pack and preview locally. The companion is separate. This command does not publish anything. |

The Lua bridge lives in [mod](mod), the local service in [server](server), shared models in [shared](shared) and the web app in [src](src). Rebuild after Lua changes and reinstall with the game closed.

This is an independent fan project. The game is required for live play. No open-source license has been selected for this repository.
