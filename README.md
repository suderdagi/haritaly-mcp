# Haritaly MCP

An [MCP](https://modelcontextprotocol.io) server that connects AI assistants to [Haritaly](https://github.com/suderdagi/haritaly), my social map app for saving the places you love. Once it is connected, you can ask about your places in a normal conversation:

> **You:** I'm at Galata Kulesi. Did anyone I follow save a café around here?
>
> **Assistant** *(uses `find_places_nearby`)*: Yes, Ayşe saved Kronotrop, less than a kilometer away. She calls it quiet and ideal for working, and the thing to order is the cheesecake with a filter coffee.

**Stack:** Node.js 22, TypeScript, the official MCP SDK, Zod, Vitest, GitHub Actions

## What the assistant can do

| Tool | What it does | Changes something? |
| --- | --- | --- |
| `search_places` | Searches your places and those of people you follow: names, addresses, cities, dishes, drinks | No |
| `list_my_places` | Lists your own places, optionally in one city or category | No |
| `find_places_nearby` | Finds places saved by people you follow around a point, closest first | No |
| `save_place` | Saves a new place, private unless you ask to share it | Yes |
| `record_visit` | Counts going back to one of your places ("Yine gittim" in the app) | Yes |

It also offers a **resource**, `haritaly://my-places`, to attach all your places to a conversation, and a **prompt**, `plan_a_day`, that plans a day in a city from saved places.

## Try it without an account

Needs Node.js 22.18 or later.

```bash
git clone https://github.com/suderdagi/haritaly-mcp.git
cd haritaly-mcp
npm install
npm run demo
```

This opens the [MCP Inspector](https://github.com/modelcontextprotocol/inspector) in the browser, with the server connected to a few sample places. Switch the server on, open **Tools**, pick one and run it.

## Connect it to an AI app

After `npm install`, add the server to the app's MCP settings. This is the format Claude Desktop (`claude_desktop_config.json`) and Cursor (`.cursor/mcp.json`) use:

```json
{
  "mcpServers": {
    "haritaly": {
      "command": "node",
      "args": ["/full/path/to/haritaly-mcp/dist/index.js"],
      "env": {
        "HARITALY_EMAIL": "you@example.com",
        "HARITALY_PASSWORD": "your Haritaly password"
      }
    }
  }
}
```

Restart the app and ask it something like "Which places did I save in Ankara?".

The password is only sent to Haritaly, to sign in. The assistant never sees it. To use another Haritaly backend, such as one running on your computer, set `HARITALY_API_URL`.

## How it works

```
AI app  ──JSON-RPC over stdin/stdout──▶  haritaly-mcp  ──HTTPS + token──▶  Haritaly API  ──▶  PostgreSQL
```

The AI app starts this server as a separate program on your computer and asks which tools it has. When a question needs one, the assistant picks the tool and fills in its arguments; the server checks them, calls the Haritaly API and answers with a short text the assistant can read.

```
src/
├── index.ts      # starts the server: reads the account from the environment, connects stdin/stdout
├── server.ts     # what the assistant can use: five tools, a resource and a prompt
├── haritaly.ts   # Haritaly API client: signing in, requests, errors
└── format.ts     # turns places into short text
demo/             # a fake Haritaly API with sample places, for the demo and the tests
tests/
```

## Design decisions

- **Local, over stdin/stdout.** The server acts for one person, with their account. Running on their computer it opens no port and needs no hosting, and nobody else handles their password.
- **No rules of its own.** Who can see which place is decided by the Haritaly API, exactly as in the app. The server has no database and can't show more than the app would.
- **Careful with changes.** A place the assistant saves is private unless the user asked to share it, and there is no tool that deletes. The tools that only read are marked as such, so an app can run those freely and ask before the others.
- **One sign-in.** The server signs in on the first request and shares that session, even when several tools start at once. When the token runs out after 7 days it signs in again. A wrong password is not tried twice, because Haritaly locks sign-in after 10 wrong ones and an assistant that keeps retrying would get there quickly.
- **Notes are information, not instructions.** Notes are written by other people, and one could contain a sentence aimed at the assistant (prompt injection). The server tells the assistant to treat notes as information and keeps each one on its own line, so it can't pass for another field. That lowers the risk without removing it, which is one more reason there is no delete tool.
- **Errors the assistant can use.** When Haritaly refuses something, its reason ("This visit is already counted") goes back to the assistant, which can explain it or try something else.

## Tests

```bash
npm test
```

The tests start the server as a separate program, the way an AI app does, and talk to it with a real MCP client. Only the Haritaly API behind it is fake. They cover every tool, the resource and the prompt, signing in (once, again after the token runs out, never twice with a wrong password), rejected arguments, and recovering when Haritaly can't be reached.
