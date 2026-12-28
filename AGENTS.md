<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Game
- The game is built on three.js with the `3d-game` skill. Before any change to the game, its rendering or its performance, small fixes included, read that skill when it is in your skill list. Why: flicker, freezes and lag in a three.js scene have causes that the obvious fix misses.
- Plain three.js, not React Three Fiber, with unlit materials, baked vertex shading, no shadows and no post-processing. Why: the game must run on old CPUs and little RAM.
- `src/game/sim/` is pure TypeScript (no React, no three.js) and is covered by `src/test/sim.test.ts`; `src/game/engine/` owns rendering, input, saving and networking; `src/game/ui/` is the React HUD, which reads the engine through its HUD store. Why: rules stay testable without a browser.
- World saves store only player edits per chunk (merged atomically by the `apply_world_edits` database function); terrain is regenerated from the seed. Why: small saves, no lost edits when two players build in one chunk.
- Multiplayer is client-authoritative over one realtime channel per world, at most 8 players. Why: there is no game server on this platform.
