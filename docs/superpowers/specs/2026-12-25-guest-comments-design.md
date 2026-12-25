# Tack: comments from guests

Status: approved by Afnizar on 2026-12-25.

## Why

Whoever runs their own Tack has to set up a Google Cloud client before anyone can comment. Skipping it leaves a Tack that is read-only and has no admin page. Afnizar wants people to be able to skip Google Cloud and still have a Tack that works.

## What Afnizar decided

- Whoever deploys Tack chooses: Google sign-in, or comments from people who are not logged in.
- The reason is to avoid the Google Cloud setup.
- Guests type a name (approach 1 below).
- Signing in through Afnizar's own Tack (approach 3) is kept for later.

He also saw, before asking for this write-up:

- One choice for the whole Tack, made in `bun run setup`, and changeable by running it again.
- The admin page opens with a one-time link from the assistant or a terminal command.
- A Tack that skipped Google stays read-only until its owner chooses.
- Anyone with the review link can use any name, and a new browser is a new person.

Everything else here is a proposal. The calls most worth checking are listed at the end.

## Goals

- From `git clone` to a first comment from a reviewer without opening Google Cloud.
- Everything a signed-in reviewer can do, a guest can do too.
- A Tack that uses Google, including Afnizar's, behaves exactly as before.

## Not in this round

- The shared sign-in service.
- A choice per project or per invited space, or both ways at once on one Tack.
- Moving a guest's comments to their Google account when a Tack switches to Google.
- Owner rights on prototypes without Google.
- Email codes, passwords, or a CAPTCHA.

It has failed if updating Tack opens commenting on a Tack whose owner did not choose it, if one guest can edit another's comments, if an admin link works twice, or if using guests makes a later switch to Google impossible.

## Approaches

1. **Guest accounts with a typed name (picked).** Tack makes a person and a session for the guest, the same records Google users get. The rules for editing, deleting and limits stay in one place. Names are not checked.
2. **A typed name tied to the browser id.** How Tack worked before 23 December. It needs a second set of rules next to the Google ones, and gives nothing extra.
3. **Google sign-in through Afnizar's Tack.** Real identity without the setup. Every copy would depend on Afnizar's server, which would also handle other teams' names and emails. Reviewers would still have to log in. Kept for later, as a third choice in setup.

## The setting

A Worker variable, `REVIEWERS`, is `guests` or `google`. It is not a secret and sits in `wrangler.deploy.jsonc` next to `HOST_NAME`.

- Missing, or any other value, means `google`. So existing Tacks do not change.
- With `google` but no Google settings, Tack is read-only, as today.
- It covers every space on the Tack, including those of invited people.

## Setup

After the contact email, setup asks:

```
How should reviewers comment?
  1. With just a name (nothing to set up)
  2. With Google sign-in (a few minutes in Google Cloud)
Choose (1)
```

- On a new Tack, Enter picks 1. On a Tack that already exists, Enter keeps what it has, which is 2 if it never chose.
- With 1, the Google step is skipped. Saved Google settings are left alone.
- With 2, the Google step runs as today, including the choice to skip it.
- The list of steps, the dry run and the closing text follow the choice.
- With 1, setup ends with an admin link in place of "It needs Google sign-in".

By hand, people add `"REVIEWERS": "guests"` to `vars`.

## What reviewers see

### Before the first comment

Where the Google button would be, there is a name field. Nothing opens in a window.

```
Composer                              Bottom of the comments list
[ Add a comment…              ]       [ Your name          ] [ Save ]
[ Your name                   ]
              Cancel   [ Post ]
```

- In the composer and in a thread's reply box, Post sends the name and the comment together. Post is disabled until both are filled in.
- Reactions, resolve, reopen and moving pins stay hidden until the person has a name, as they are for signed-out people today. Saving a name at the bottom of the list turns them on without commenting.
- The last name used on that address is filled in already on other prototypes there. It is never sent before the person presses Post or Save.
- If the name is saved but the comment fails, the text stays and Post tries only the comment again.
- Names are 1 to 60 characters of plain text.

### After that

- The bottom of the list shows initials, the name and "Change name", in place of "Sign out". A new name also shows on their earlier comments in that project.
- A guest is remembered in that browser, for that project and address, until a year passes without use. If it ends, the text stays and the name field returns.
- Guests have initials, never a photo.

### On a Tack that switched

- **Guests to Google:** guests can no longer write and see "Continue with Google". Their comments stay under the typed name, with a small "Guest" next to it so it is not mistaken for a checked name. Only an owner or the assistant can then delete them.
- **Google to guests:** people already signed in stay signed in until that ends, then type a name. Their old comments stay theirs only while signed in.

## Who can do what

| Action | Guests mode |
| --- | --- |
| Read | Anyone with the review link |
| Post, reply, react, resolve, reopen, move a pin | Anyone who gave a name |
| Edit a comment | Its writer, in the same browser |
| Delete a comment or thread | Its writer, in the same browser, or the assistant |
| Block a person | Nobody. See below |

**Blocking.** Blocking needs an owner who is signed in with Google, so a Tack that only ever used guests has none. For unwanted comments the host deletes them through the assistant, and makes a new review code to shut out everyone who does not get the new link.

The server enforces every row, as it does now.

## Admin page without Google

- A new assistant tool, `create_admin_link`, returns a link to `/admin/open/<code>`. Only tokens of the host's own space have it, like the invite tools. Its description tells the assistant to give the link only to the person who asked.
- `bun run admin-link --remote` in `packages/api` prints the same kind of link. Without `--remote` it uses the local database, like `bun run token`.
- A link works once, for 15 minutes. Only its hash is stored.
- Opening it shows a page with an "Open your admin page" button. Only the press uses the link up, so a chat app that previews links cannot spend it.
- The press starts the same 7-day admin sign-in as Google does, with the same cookie and the same "Sign out". A used, old or wrong link says so and explains how to get another.
- This sign-in belongs to the Tack and not to a person. It creates no owner, so the owner email still works if the Tack later turns on Google. The page shows `HOST_NAME`.
- Links work in both modes. The sign-in page at `/admin` shows the Google button when Google is set up, and says how to get a link when it is not.

The assistant reads comments that anyone with the link can write, so a comment could ask it to post an admin link in a thread. The tool tells it not to, and the `reply` tool refuses text that holds an admin or invite code.

A host token can already list and invite people, so making this link gives it little it did not have. One thing is new: revoking a token does not end an admin sign-in that was started from its link. It ends on "Sign out" or after 7 days.

## Invites in guests mode

Invites work the same: a private space, a token and the command to connect. Nobody becomes the owner on a prototype, because that takes a Google sign-in, so invited people moderate through their assistant. The invite page and the tool descriptions leave out the Google step. The email is still asked for, to tell people apart and in case the Tack turns on Google later.

## How it works

- `POST /v1/guest` with a name creates the person, the session and the author, and returns the same answer as `POST /v1/session`. It goes through the existing gate: project key, review code, allowed origin. It is refused unless the Tack is in guests mode. It has its own limit per IP address, because a new guest would otherwise get a fresh write limit each time.
- `PATCH /v1/guest` changes the name of the guest whose session is sent.
- A guest is a row in `users`, marked as a guest, with an empty email and no row in `identities`. Authors carry the same mark, since the API reads names from there.
- The gate refuses a guest's session for writing when the Tack is in Google mode, with the existing `sign_in_required`. A read treats it as signed out.
- `/boot` returns `signIn: 'guest'` in guests mode.
- The API's person gains `guest`. The assistant's tools return it too, and say that a guest's name is typed by them and not checked.
- Admin links get their own small table. An admin session from a link carries a fixed marker where the user id would be, and the check for the host accepts that marker only on admin sessions.

All database changes are additions.

## Words to change

- README, and the docs `self-hosting`, `start`, `setup`, `reviewers`, `assistant`, `privacy-and-security`, `known-limits` and `troubleshooting`.
- `/privacy` describes only the mode the Tack is in. In guests mode it covers the typed name and the key kept in the browser, and leaves out the Google parts.
- The landing page says in four places that people sign in with Google. It is served by every copy, so it should say that whoever runs Tack chooses between a name and Google.

## Limits to document

- Names are not checked. Anyone with the review link can write under any name, and the assistant reads what they write.
- Clearing the browser, a private window or another device makes a new guest, who cannot edit the earlier comments. Safari may clear a site's storage after 7 days without a visit.
- On a shared computer the next person continues as the last guest. Changing the name changes it on the earlier comments too.
- There is no blocking without Google.

## Checks

- API tests: each row of the table above; a guest against another guest's comments; guest creation in Google mode; a guest session after a switch; a missing or misspelled setting; the limit on new guests.
- Admin link: works once, expires, is not spent by opening it, is refused for an invited space's token, does not work on a prototype, and does not stop the owner email from working later.
- Setup tests: both choices, Enter on a new and on an existing Tack, the dry run, and rerunning to switch.
- Browser tests: first comment as a guest, reply, reload, change name, a failed post after the name was saved, and the existing Google tests unchanged.
- A security review of the guest route and the admin link before it goes live.
- Screenshots of the name field in light, dark and on a phone for Afnizar, before polishing.

## Going live

The database is updated before the deploy, as usual. Afnizar's Tack has no `REVIEWERS` setting, so it stays on Google. The push, PR, merge, database update and deploy each wait for an OK.

## Left to the builder

- Column and table names, and how the routes are split over files.
- Exact limits per IP address, as long as an office behind one address is not shut out.
- Placement and styling of the name field within Tack's existing tokens and themes.

## Calls to check

1. In guests mode nobody can block people. The assistant and a new review code are the tools.
2. When a Tack switches to Google, guest comments keep their typed name and do not move to anyone's account.
3. On a new Tack, "just a name" is what Enter picks.
4. Guests are remembered for a year without use, where Google sign-ins last 30 days, because a guest who is forgotten cannot get their comments back.
5. The landing page's text about Google changes, also on Afnizar's own Tack.
