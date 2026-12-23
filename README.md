# vibes-sentinel

A small framework for running anonymous surveys in a Telegram group. Members tap a link, answer inside Telegram with no login, and everyone can see the results. Each member can answer once, and the server can't tell whose answers are whose.

It runs on one Cloudflare Worker and one D1 database, and the free plan is enough. Surveys are JSON files.

<table>
  <tr>
    <td width="25%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/intro-dark.webp"><img src="docs/intro-light.webp" alt="Start screen of a survey, with the number of questions and an Anonymity by design button"></picture></td>
    <td width="25%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/slider-dark.webp"><img src="docs/slider-light.webp" alt="A question answered by dragging a slider, set to $45"></picture></td>
    <td width="25%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/results-dark.webp"><img src="docs/results-light.webp" alt="Live results with a bar chart for each question"></picture></td>
    <td width="25%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/anonymity-dark.webp"><img src="docs/anonymity-light.webp" alt="Explanation of how answers stay anonymous, with a key fingerprint to compare"></picture></td>
  </tr>
  <tr>
    <td align="center">Start</td>
    <td align="center">Answer</td>
    <td align="center">Live results</td>
    <td align="center">How it stays anonymous</td>
  </tr>
</table>

## Try it locally

You need Node 22 or newer.

```bash
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

Open http://localhost:5173. Outside Telegram, `DEV_MODE=1` lets the browser act as a test member. Add `?dev=2` (any number) to be a different member, or `?startapp=example` to open a survey directly.

To fill the results screen with random answers, run this while the dev server is running:

```bash
npm run seed -- example 24
```

## Make it yours

| To change | Edit |
|---|---|
| The surveys | [surveys/](surveys): one JSON file each |
| Colours, spacing and fonts | the variables at the top of [src/styles.css](src/styles.css) |
| The browser tab title | [index.html](index.html) |
| What the bot says | [worker/bot.ts](worker/bot.ts) |
| Bot, group and admin settings | [wrangler.jsonc](wrangler.jsonc) |

## Write a survey

Copy [surveys/example.json](surveys/example.json), which uses every question type. Give the file a unique `id` made of letters, numbers, `-` and `_`, and don't start it with `r-`.

| `type` | What people see | Extra fields |
|---|---|---|
| `single` | Pick one | `options` |
| `multi` | Pick several | `options`, `max`. Add `"exclusive": true` to an option for "None of these" |
| `scale` | A row of whole numbers | `min`, `max`, `minLabel`, `maxLabel` |
| `slider` | A number on a draggable track | `min`, `max`, `step`, `default`, `prefix`, `suffix`, `softMax` (where the track ends until you hold against it) |
| `ranking` | Drag to reorder | `options` |
| `text` | Free text | `placeholder`, `maxLength` |

Every question has an `id` and a `title`. These are optional:

- `description`: a line under the title.
- `optional: true`: lets people skip it.
- `showIf`: shows the question only after certain answers, such as `{ "question": "attended", "in": ["yes", "part"] }`. Use `equals`, `in` or `notIn`, or a list of conditions that must all match.
- `followUp: true`: puts the question on the same screen as the one before it. Use it with `showIf`.

Options can be plain strings or `{ "value": "…", "label": "…" }`.

The survey itself can also have:

- `subtitle` and `description`.
- `opensAt` and `closesAt`: ISO dates.
- `results`: `"live"` (the default), or `"after_close"` to hide results until `closesAt`.
- `links`: extra links on the thank-you screen, each `{ "title", "body", "url", "icon" }`, where `icon` is `read` or `chart`.

Avoid changing question ids or option values once people have started answering.

## Deploy

1. **Create the bot.** In Telegram, message [@BotFather](https://t.me/BotFather), send `/newbot`, and keep the token.
2. **Create the database**, then paste the `database_id` it prints into [wrangler.jsonc](wrangler.jsonc).
   ```bash
   npx wrangler login
   npx wrangler d1 create vibes-sentinel
   ```
3. **Deploy.** Note the `https://….workers.dev` address it prints.
   ```bash
   npm run deploy
   ```
4. **Add the secrets.** Paste the bot token for the first. For the other two, use long random strings of letters and numbers.
   ```bash
   npx wrangler secret put BOT_TOKEN
   npx wrangler secret put ID_SALT
   npx wrangler secret put BOT_WEBHOOK_SECRET
   ```
   Don't change `ID_SALT` while a survey is open, or members could answer twice.
5. **Create each survey's signing key.** The Worker can do this itself, but it may go over the free plan's CPU limit.
   ```bash
   npm run keygen -- example
   ```
6. **Connect the bot to the Worker.**
   ```bash
   curl -X POST https://<your-worker>.workers.dev/bot/setup
   ```
7. **Register the Mini App.** In @BotFather, send `/newapp`, pick your bot, give it the Worker address, and use the short name `survey` (or change `MINI_APP_NAME` to match).
8. **Fill in the settings.** Add the bot to your group. Send it `/id` in a private chat to get your id, and in the group to get the group's id. Put them in `ADMIN_USER_IDS` and `GROUP_CHAT_ID` in [wrangler.jsonc](wrangler.jsonc), set `REPO_URL` to your public repo, and run `npm run deploy` again.

**If `GROUP_CHAT_ID` is empty, any Telegram user can answer. Never set `DEV_MODE` in production.**

Then, as an admin, send `/post example` to post a survey to the group and `/results example` to post a link to its results.

## How the anonymity works

1. **Membership.** Telegram gives the app signed proof of who the member is. The server checks it, checks they're in the group, and allows each member one token per survey.
2. **Blind token.** The member's phone makes a random token and scrambles ("blinds") it. The server signs the scrambled version without seeing the token (RSA blind signatures, [RFC 9474](https://www.rfc-editor.org/rfc/rfc9474)).
3. **Anonymous submit.** The answers are sent with only the unscrambled token and signature, and no Telegram identity. The server can check the signature is its own, but not which member it was for.

The `issuances` table knows who got a token but not what they answered. The `responses` table knows what was answered but not by whom. Neither keeps insertion order, and responses store only the day they arrived.

The code to check is [src/lib/token.ts](src/lib/token.ts), [src/lib/api.ts](src/lib/api.ts) and [worker/index.ts](worker/index.ts). If `REPO_URL` is set, the app links members to the code and lets them ask an AI to audit it.

### What it doesn't protect against

- **Answers that identify someone.** In a small group, a few specific answers or a free-text comment can be enough. Think about this when you write the questions.
- **Timing.** Someone with access to the Cloudflare account could compare request times, or database history, to guess who sent what.
- **A changed app.** Members trust that the code running is the code published. Whoever deploys it could deploy something else.

### The shared link

After answering, people can pass on `/s/<survey-id>`, which opens in any browser with no sign-in. Those answers are kept in their own table and shown under a separate tab, never mixed with the group's. Nothing stops someone answering twice through it.

## Project layout

```
surveys/   your surveys
shared/    types and survey logic used by both sides
src/       the app (React)
worker/    the API, the bot and the token signing (Cloudflare Worker)
scripts/   signing keys, and test data for local development
docs/      screenshots for this page
```

## License

[MIT](LICENSE)
