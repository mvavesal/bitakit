# After the hand-in: status, a rejection, a new version, a changed page

Use this when the user asks how a hand-in is doing or wants to change an item that is on the
marketplace. Reading is always fine; anything that uploads, submits or removes waits for the
user's word.

## Read the status

```sh
npx bitakit marketplace status          # the publisher's versions handed in, and its items
npx bitakit marketplace status --json   # the same as data
npx bitakit whoami                      # which publishers this computer can publish for
```

A version handed in is one of:

| Status      | Means                                                | Next                                        |
| ----------- | ---------------------------------------------------- | ------------------------------------------- |
| `draft`     | Uploaded; only the publisher sees it                 | The person looks at the preview and submits |
| `submitted` | Waiting for a reviewer                               | Wait; nothing to do                         |
| `approved`  | Listed on the marketplace                            | Nothing                                     |
| `rejected`  | The reviewer sent it back, with a note that says why | Fix what the note names and hand in again   |

Both commands need the publisher key of this computer or of the environment; they only read.
Without a key they say so: the user signs in, you do not.

## A rejection

1. Read the reviewer's note in `npx bitakit marketplace status` (`note` with `--json`).
2. Fix what it names. Run `npx bitakit marketplace check`: a note about the page is usually a
   finding there too.
3. A fix in the page alone (text, pictures, title, summary) needs no new version. A fix in the
   package needs one: see below.
4. Tell the user what you changed and give them the commands of
   [human-steps.md](human-steps.md). They hand in and submit again.

## A new version

1. Change the package and raise `version` in `package.json` the way the repository does it.
2. Update the page where the change shows: take the pictures again
   (`npx bitakit marketplace shots --sheet`), update the text, run
   `npx bitakit marketplace check` until it is ready.
3. Stop with the ready report. The person releases the version on npm and runs
   `npx bitakit publish`; never type `version` or `artifact` into `marketplace/listing.json`.

## A changed page, without a new version

An item has one page beside its versions, and the `marketplace/` folder is that page. For a
version that is on the marketplace already, `npx bitakit publish` hands in only the folder's
changed page, or nothing when nothing changed. Only that command knows which: it says so, and
with `--json` it answers `change` as `page` or `none`. A dry run never asks the marketplace, so
it lists every file of the folder whatever is published already.

The changed page is a draft with its own preview link, and `--submit` hands it in for review; an
official publisher's page is public at once. The marketplace keeps one page draft per item: a new
one replaces it. While a page change waits for review, the next one is refused until the change is
reviewed or the person withdraws it.

The page can also be edited on the marketplace's website. When both the website's page and the
folder's changed, the command stops and names the choice:

- `npx bitakit publish --page folder`: the folder's page replaces the website's.
- `npx bitakit publish --page site`: the website's page stays.

Never choose for the user: show them both and ask.

## Bring the website's page into the folder

```sh
npx bitakit marketplace pull --dry-run   # what would be written and removed; changes nothing
npx bitakit marketplace pull             # writes the page into marketplace/
npx bitakit marketplace open             # opens the item on the publisher's desk on the website
```

`pull` writes the text, the pictures, the videos and the title, summary and documentation link
as the marketplace shows them, and removes files that are no longer on the page. Show the user
the `--dry-run` answer first, and pass `--yes` only when they agree to the removals. After a
pull, run `npx bitakit marketplace check`: a picture added on the website may not be a standard
size.
