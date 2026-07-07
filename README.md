# focalboard-mcp

An [MCP](https://modelcontextprotocol.io) server for [Focalboard](https://www.focalboard.com/), the self-hosted
Trello/Notion/Asana alternative. Lets an MCP client (Claude Code, Claude Desktop, etc.) read and manage boards and
cards on a self-hosted Focalboard instance.

Property values are matched by human-readable name and label (e.g. `"Status": "Done"`), not by Focalboard's
internal property/option ids, so the model doesn't need to know your board's schema up front. Unknown property/option
names get a "did you mean" suggestion instead of a bare error.

Built directly against Focalboard's server source (`server/api/*.go`, `server/model/*.go`, and the webapp's block
components) rather than reverse-engineered from another wrapper — this is what surfaced a few things other
Focalboard MCP servers get wrong or skip entirely: cards have a dedicated, flat-properties API distinct from the
generic blocks API; creating a block requires client-supplied non-zero timestamps or the server 400s; login itself
needs the `X-Requested-With` CSRF header, not just authenticated requests; checklist items only render in
Focalboard's UI if you also append them to the card's `contentOrder`; a card's actual body text lives in separate
`text` content blocks, not on the card itself; and image attachments come back from Focalboard's file endpoint as
`application/octet-stream` regardless of the real file type, so `get_card` derives the MIME type from the filename
extension instead of trusting that header.

## Tools

| Tool | Description |
|---|---|
| `list_teams` | List teams visible to the authenticated user |
| `list_boards` | List boards for a team (`teamId` optional if the instance has only one team) |
| `get_board` | Get a board's properties (columns) and their options |
| `search_boards` | Search board titles across the whole instance |
| `list_cards` | List cards on a board, with properties resolved to names/labels |
| `find_cards` | Fuzzy-search card titles on a board |
| `get_card` | Get a card by id, including properties, body content, comments, checklist items, and any attached images |
| `create_cards` | Create one or more cards on a board |
| `update_card` | Update a card's title and/or properties |
| `delete_card` | Delete a card |
| `add_comment` | Add a comment to a card |
| `add_checklist_item` | Add a checklist item to a card |
| `set_checklist_item` | Check/uncheck a checklist item |

## Setup

Requires Node.js >= 20.

```bash
pnpm install
pnpm build
```

Configure credentials via environment variables (see `.env.example`):

```bash
FOCALBOARD_HOST=https://your-focalboard-instance.example
FOCALBOARD_USERNAME=your-username
FOCALBOARD_PASSWORD=your-password
```

The server authenticates via Focalboard's session login (`POST /api/v2/login`) and re-authenticates automatically
if the session expires. There is currently no supported way to use a long-lived personal access token instead.

### Register with an MCP client

Prefer pointing the command at your `.env` file over passing credentials as `-e`/`--env` flags — those end up in
plaintext in the client's own config file and shell history.

```bash
pnpm build
claude mcp add focalboard -s user -- \
  node --env-file=/absolute/path/to/focalboard-mcp/.env /absolute/path/to/focalboard-mcp/dist/index.js
```

`-s user` makes it available in every Claude Code session, not just this repo. New MCP server registrations need a
fresh session to be picked up — an already-running session won't see it.

## Development

```bash
pnpm dev         # run from source with tsx
pnpm typecheck
pnpm lint
pnpm test        # watch mode
pnpm test:run    # single run
pnpm smoke       # read-only sanity check against your real instance
pnpm backup      # export all teams/boards/cards to backups/*.json (gitignored)
pnpm write-test  # create/update/comment/checklist/delete a throwaway card on a test board, end to end
```

## License

MIT
