# Crown Council · 王冠议会

**[简体中文](README.zh-CN.md)** · English · [Player guide (中文)](docs/单机版使用说明.md) · [Build and release notes (中文)](docs/发布检查.md)

Chair a council in **Total War: WARHAMMER III**. Ask your treasurer whether the capital can afford an upgrade, hear the opposition, then approve a proposal and follow the result back in the game.

`wh3-crown-council` pairs a single-player Lua mod with a local Windows companion. The in-game **政务终端** button opens a WPF messenger for meetings, direct messages, orders and model settings. A native quick chat and the full web app remain available. The interface and example commands are in Simplified Chinese. This unofficial Windows x64 beta was developed with WH3 9.0.6 on Steam.

![The Empire council in the built-in gallery, showing its officers, portraits and secretary’s role](docs/atlas.png)

*The gallery includes 25 races and a separate profile for rogue armies. This preview uses the built-in roster.*

## Your first council

1. Click **政务终端** in a single-player test campaign. Check the turn, treasury and provider in the window. **离线简报** can report known data and handle supported direct commands.
2. Find the treasurer among your contacts. Ask **本回合国库还有多少？先扩军还是建设？** in a private chat. Or open **本回合例会**, choose **全员发言** and send a message to the whole council.
3. Check **授权** (approvals). Try **保留 600 金币作为储备。** to set a local spending reserve. Tax, construction and end-turn orders can change your live game.
4. Read the response in chat or open **批件** for decisions and game receipts. Check the game before repeating any unverified command.

| Area | What you can do |
| --- | --- |
| Council | Set up departments, appoint officials and choose how much detail to model at the central, province and settlement levels. Roles, budgets and memories belong to the companion. |
| Campaign | Review supported construction, camp, taxation and research orders. Delegate selected approvals with spending limits. End turns and follow results on the active campaign branch. |
| Battle | Assign selected units to an adjutant, issue orders in chat and take back control. Local logic and the game's controllers handle movement between messages. |
| Chronicle | Revisit meetings, appointments and battle reports by campaign. Save snapshots support review and planning. Live orders require the matching single-player session. |

Some actions change the game view. Recruitment and certain edict actions require panel access. Grant it in the in-game settings or per proposal on the web. Loading a save or ending a turn changes the game state. Save progress in WH3 as usual.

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
3. Choose **政务终端** from the main menu, campaign or battle. The local build starts its companion on demand. The adjacent **快聊** option opens native game controls. Use the [web council](http://127.0.0.1:37831/) for additional management tools.
4. To try the web app without installing the mod, run `npm run local:start` after building and open the same address. Stop it with `npm run local:stop`. Closing the tab alone leaves the service running.

Disable the mod in Mod Manager and restart the game to pause integration. Use **移除组件** in the installer to remove the registered game components. Back up your data before moving or replacing the checkout.

## Using the desktop council

- Select a group or a person on the left. Search with `Ctrl+F`, create a group with **＋**, and choose **@ 点名** to mention one or more people. **全员发言** applies to one message. The main menu is a temporary preview.
- Use `Ctrl+V` to paste, `Enter` to send and `Shift+Enter` to add a line. Scroll up for earlier messages. Each chat keeps its draft. Replies stream when supported. Stopping a reply does not reverse orders already sent.
- **随行小窗** keeps a compact window on top. Press `Esc` to leave a subpage or minimize the chat. The WPF window takes keyboard focus when you type. Replies will not re-open it. Borderless mode is recommended. The game's focus and pause settings still apply.
- From a private chat, **人物** opens the character card. Request a specialist by messaging the secretary, e.g. **给朕找一位通晓中古战锤历史的智囊**. **生成肖像** uses an online image provider and may consume quota.
- Use the message toolbar for discussion only (**仅讨论**) or an explicit order (**明确下令**). **结束本回合** requests the end of the current turn. Decisions and verified game receipts are shown separately.
- **授权** saves separate policies for government and battlefield orders. New assignments default to automatic approval. You can require review for major decisions or every proposal. Focus-changing panel actions need a separate permission. Existing orders retain their status.
- Select **切换** below the crown for Codex, OpenAI API, a compatible service or offline mode. For compatible services use a Chat Completions base URL, model ID, reasoning level and API key. Click **保存并使用**. In a private chat a character can override the model and effort for single-speaker replies. Multiple speakers share the global profile.
- In battle, **态势与点兵** lists your forces and currently visible enemies by type. Choose a unit and action to fill an editable draft. **让骑兵在外围机动** delegates flanking and may lead to engagement. **收回** recalls command. Minimizing the chat leaves assignments running.
- **原生快聊**, **议会快聊** and **战术快聊** open the native panel. Selecting an API there opens its settings in WPF. The Workshop candidate needs a separately running companion and omits the local paste helper.

## Models and privacy

- Start offline, use an already signed-in local Codex CLI, or configure an OpenAI or compatible API in the app. Online requests send relevant messages and game context to your chosen provider. Usage limits and charges depend on that provider. Sequential debates can make multiple requests.
- On Windows the companion uses current-user DPAPI protection for API keys saved through the terminal or web settings. Keys stay outside game files and council archives. A new compatible endpoint needs a fresh key or explicit keyless mode. Use **清除密钥** in that provider's settings to forget its saved key. Reconfigure on another computer or Windows account. Never post credentials in chat, code or issue reports.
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
