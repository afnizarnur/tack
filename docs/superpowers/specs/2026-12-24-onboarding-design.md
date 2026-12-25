# Tack: onboarding for people who add it to their own project

Status: direction approved by Afnizar on 2026-12-24. He asked for all of it in one go, built with subagents. The landing page's look is still his to pick.

## Why

Tack works, but nobody new can get in. The landing page only speaks to reviewers, the docs sit in a private repo, only Afnizar can make a token, every token can read and delete every project, and running a copy means editing his details out of the code.

It has worked if someone new gets their first comment without messaging Afnizar for help.

## What Afnizar decided

- It is for people he would invite himself.
- Tack also becomes open source.
- Both are built together, not one after the other.

Everything else here is a proposal or a builder's call.

## Goals

- Someone can run their own Tack with one guided command. Nothing in the repo points to Afnizar's domain, database or email.
- Afnizar can invite someone with a link. They get their own space and token, and cannot see or touch anyone else's projects.
- The docs are on the Tack site, built from the same files as the repo, with a prompt to paste into a coding assistant.
- The landing page lets people try the real widget without signing in.

## Not in this round

- Open sign-up, a dashboard, payments, teams inside an invited space.
- Token management in the browser, or OAuth for the MCP.
- Rewriting git history.

It has failed if an invited person can read, change or infer the existence of a project outside their space, if existing tokens or reviewers lose access, or if the demo sends anything to a server.

## Approaches

1. **Invite links on top of workspaces (picked).** The tables already carry a workspace id. An invite makes a new workspace and a token for it. Small, and existing data stays in `default`.
2. **One token per project.** Simple to check, but an invited person could not create projects, so Afnizar stays in the middle.
3. **Self-serve sign-up with Google.** The least work per person, but opens his Tack to strangers, which he did not choose.

## Access and invites

- Every token acts only inside its own `workspace_id`. This covers every MCP tool and every `/admin` route: list, create, update, threads, comments, reactions, and matching a project by url. A project outside the space answers exactly like one that does not exist, and is never named in `candidates`.
- `default` is the host's space. Existing tokens, projects, owners and blocks stay there and behave as today.
- Only `default` tokens get three more MCP tools: `create_invite` (name, email, returns a link once), `list_invites`, `revoke_invite`. Revoking a waiting invite cancels it. Revoking an accepted one ends that space's tokens; its prototypes keep working, and the answer says so. Other tokens do not see these tools.
- New `invites` table: id, name, email, code hash, created, expires (7 days), accepted, revoked, workspace id. `workspaces` gains a nullable `owner_email`. Tables and columns are only added, so the old Worker still runs against the new database.
- The link is `/invite/<code>`. Opening it only shows a page, because chat apps open links to preview them. Pressing Accept (a POST) spends the invite once, atomically, and creates the workspace and token.
- The accepted page shows the token once, the `claude mcp add` command, and the setup prompt. The prompt does not contain the token. Reloading does not show the token again.
- Bad, spent, expired and revoked codes give the same plain page.
- Invite pages are `no-store`, `no-referrer`, cannot be framed, are rate limited by IP, and escape every value. The code and token are never logged.
- The first person to sign in with the invite's verified Google email becomes owner of that space, the same rule as `OWNER_EMAIL`.
- An invited space can hold 20 projects.

## Running your own

- `bun run setup` at the root asks for the address, the host's name and a contact email, then: checks the Cloudflare login, creates or reuses the database, writes `packages/api/wrangler.deploy.jsonc` (ignored by git), applies migrations, asks for the Google settings with the exact redirect address to paste, deploys, and makes the first token. It ends by printing the `claude mcp add` command.
- It can be run again safely, says what it will do before it changes anything on Cloudflare, and has `--dry-run`. Without a domain it uses `workers.dev`.
- `packages/api/wrangler.jsonc` keeps only neutral settings for local work and tests. `bun run --cwd packages/api deploy` uses the deploy file and stops with a clear message if it is missing. It must never deploy the neutral file.
- `/privacy` is served by the Worker, with the host's name and contact email from settings `HOST_NAME` and `CONTACT_EMAIL`. If they are missing it says so instead of showing someone else's.
- Licence: MIT.

## Docs

- The markdown files in `docs/` stay the only source. The build turns the public ones into `/docs/*` pages, and also serves each as `.md` plus `/llms.txt`, so an assistant can read them.
- Order: Start here, Add Tack to your project, For reviewers, Work with your assistant, Themes, Run your own, Privacy and security, Known limits, If something is wrong.
- `docs/superpowers` and `docs/design` are not published on the site.

## Landing page

- For people adding Tack, with one line for reviewers who arrive from a link.
- People can try the real widget on the page. A demo script answers its requests in the browser, with a few sample threads. Nothing is sent or kept, and the page says so.
- Two ways in: "Run your own", and a line saying invites to this Tack come from its host.
- Three looks are made as mockups first. Afnizar picks.

## Needs Afnizar's OK

Making the repo public, merging, applying the migration to the live database, deploying, and sending any invite.

## Checks

- Tests that a token from one space gets nothing from another, for every tool and route.
- Invite tests: preview does not spend it, two accepts at once give one space, expired, revoked, wrong code, escaping.
- Setup tests with a fake wrangler. A dry run changes nothing.
- Browser tests: the demo posts, replies and resolves with no network requests to `/v1`, and the docs pages load.
- A separate security review, a secret scan of the full history, and the full suite once at the end.
