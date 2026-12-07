# Pictures: the standard, the scene list, the cover and the icon

Every item shows its pictures the same way: the same sizes, light and dark, the same file names.
`npx bitakit marketplace shots` takes them from a list of scenes, so you write no script. This is
page standard version 1.

## Sizes

| Name     | Window (CSS pixels) | File at scale 2              |
| -------- | ------------------- | ---------------------------- |
| `phone`  | 390 × 844           | 780 × 1688                   |
| `tablet` | 820 × 1180          | 1640 × 2360                  |
| `laptop` | 1440 × 900          | 2880 × 1800                  |
| `large`  | 1920 × 1080         | 1920 × 1080 (always scale 1) |

- Scale 2 is the default. A file at scale 1 of a size passes the check too.
- Every size exists in light and in dark. A shot is a size, or a size with `-dark`: `phone`,
  `phone-dark`, `tablet`, `tablet-dark`, `laptop`, `laptop-dark`, `large`, `large-dark`.
- `large` is optional everywhere.
- A page shows at most 10 pictures. One picture file holds at most 2 MB.

## The set per sort

The sort of an item is read from what the package ships, never typed
([sorts.md](sorts.md)). A scene without its own `shots` gets the set of its position: the first
scene of the list is the main scene.

| Sort          | Main scene                                     | Each further scene | The check asks for        |
| ------------- | ---------------------------------------------- | ------------------ | ------------------------- |
| `feature`     | `laptop`, `laptop-dark`, `tablet`, `phone`     | `laptop`           | pictures, a phone, a dark |
| `app-layout`  | `laptop`, `laptop-dark`, `tablet`, `phone`     | `laptop`           | pictures, a phone, a dark |
| `sign-in`     | `laptop`, `laptop-dark`, `phone`               | `laptop`           | pictures, a phone, a dark |
| `error-pages` | by position, see below                         | `laptop`           | pictures, a phone, a dark |
| `theme`       | `laptop`, `laptop-dark`, `phone`, `phone-dark` | `laptop`           | pictures, a phone, a dark |
| `skill`       | `laptop`                                       | `laptop`           | nothing                   |
| `headless`    | `laptop`                                       | `laptop`           | nothing                   |
| `starter`     | `laptop`, `laptop-dark`, `phone`               | `laptop`           | pictures, a phone, a dark |

Error pages show one screen per scene: the first scene on `laptop`, the second on `laptop-dark`,
the third on `phone`, every further one on `laptop`. List them as not found, error, forbidden.

The first picture is the one cards and the cover use: make the main scene the one that explains
the item at a glance.

## File names

`NN-<scene>-<size>[-dark].png`, written to `marketplace/screenshots/`. A feature with the scenes
`overview` and `settings` gets:

```text
marketplace/screenshots/01-overview-laptop.png
marketplace/screenshots/02-overview-laptop-dark.png
marketplace/screenshots/03-overview-tablet.png
marketplace/screenshots/04-overview-phone.png
marketplace/screenshots/05-settings-laptop.png
```

The command names the files; do not rename them. The number orders the pictures on the page and
covers every scene, so taking only some scenes later keeps the other names. The size and light or
dark are read from the name and from the file's pixels. In a name, `-wide` reads as `laptop`. The
listing and the page text name a picture without the folder: `screenshots/01-overview-laptop.png`.

## How a picture is taken

The command does this for every picture, so two runs give the same pixels:

1. The window, not the whole page (a scene may ask for the whole page with `fullPage`).
2. The page is the app's own. A page that answers with an error status (404, 500) is a problem,
   not a picture: correct the scene's `path`. So is a page that ends on another site, after a
   redirect or a link a step followed. Error pages as an item (`error-pages`) are the one
   exception for the status: those screens are what they show.
3. It waits until the app's runtime is ready, the network is quiet and the fonts are loaded.
4. Hidden: the framework's development badge, Devtools, the text cursor, scrollbars.
5. Toasts have left. One that stays is a problem: close it with a step, or keep it on purpose
   with `keepToasts`.
6. Motion is reduced and animations have finished.
7. Language `en-US`, time zone UTC, and a clock that starts at the same instant for every
   picture (15 January 2026, 10:00 UTC) and runs from there. A date on the page is the same on
   every run; a page that shows seconds is not.
8. Dark is checked on the picture itself: a dark picture that came out light (the mean luminance
   of its pixels is 0.5 or more, white being 1) is reported, not saved.
9. Sample data only: no real names, mail addresses or keys.

A picture with a problem is not written; the answer names the problem. An earlier file of that
name is not removed: it stays as it is, and the problem ends by saying that it was kept. It may
be older than the page, so take the picture again once the problem is fixed.

## The scene list: `marketplace/shots.json`

One entry per scene: a page of the running app, what to do on it first, and the shots to take.

```json
{
  "scenes": [
    { "name": "overview", "path": "/price-badge", "caption": "A price in the chosen currency" },
    {
      "name": "discount",
      "path": "/price-badge",
      "steps": [
        { "click": { "role": "button", "name": "Apply 10% discount" } },
        { "waitFor": { "text": "Discounted by 10%." } }
      ],
      "shots": ["laptop-dark", "phone"]
    },
    { "name": "settings", "path": "/settings/price-badge", "shots": ["laptop"] }
  ]
}
```

For a feature this list gives seven pictures: `01-overview-laptop.png`,
`02-overview-laptop-dark.png`, `03-overview-tablet.png`, `04-overview-phone.png`,
`05-discount-laptop-dark.png`, `06-discount-phone.png` and `07-settings-laptop.png`.

| Field        | Meaning                                                                             |
| ------------ | ----------------------------------------------------------------------------------- |
| `name`       | The scene's part of the file names: lowercase words joined by `-`, each name once   |
| `path`       | The page's path in the app, starting with one `/`; never another site               |
| `caption`    | What the pictures show, in a few words: the alt text and the overview sheet's label |
| `steps`      | What to do before the picture, in order                                             |
| `shots`      | The shots of this scene; without it the scene gets its sort's set                   |
| `fullPage`   | `true` takes the whole page instead of the window                                   |
| `keepToasts` | `true` keeps toasts in the picture                                                  |

The file is strict: an unknown or misspelled field is an error, not an ignored wish.

### Steps

| Step word | Does                       | Example                                                                       |
| --------- | -------------------------- | ----------------------------------------------------------------------------- |
| `click`   | Clicks a target            | `{ "click": { "role": "button", "name": "Add" } }`                            |
| `fill`    | Types `value` into a field | `{ "fill": { "label": "Price", "value": "49" } }`                             |
| `press`   | Presses a key              | `{ "press": "Enter" }` or `{ "press": { "label": "Price", "key": "Enter" } }` |
| `waitFor` | Waits until a target shows | `{ "waitFor": { "text": "Saved" } }`                                          |

A step names its target with exactly one of:

| Target   | Finds                                                                       |
| -------- | --------------------------------------------------------------------------- |
| `role`   | An ARIA role such as `button` or `link`; add `name` for its accessible name |
| `text`   | Visible text                                                                |
| `label`  | A form field by its label                                                   |
| `testId` | A `data-testid` value                                                       |

`name` belongs to a `role` only. `"exact": true` matches the whole name or text with its case;
without it a part of it is enough.

Anything a step cannot reach belongs in the playground's sample data, not in a script of your own.

## Run it

```sh
npx bitakit marketplace shots --sheet                      # every scene, plus the overview picture
npx bitakit marketplace shots --scene discount             # only these scenes (comma-separated)
npx bitakit marketplace shots --only phone,laptop-dark     # only these shots
npx bitakit marketplace shots --url http://localhost:3000  # an app that runs already
npx bitakit marketplace shots --json                       # the answer as data
```

- Without `--url` the command starts the package's playground (for a starter, the app itself) on
  a free port, takes the pictures and stops it again.
- `--scale 1` writes files at scale 1; `--timeout <ms>` is the time budget for one picture.
- A run of every scene (neither `--scene` nor `--only` given) also removes the files this command
  wrote earlier and no scene gives any more, and names them in `removed`. Those are only names
  spelled exactly `NN-<scene>-<size>[-dark].png`. Every other file stays, also one that looks
  like a picture of the page: another extension (`.webp`, `.jpg`, `.PNG`), the older `-wide`, a
  number without its leading zero. With `--scene` or `--only` nothing is removed.
- `--scene` or `--only` without a name (an empty variable) is a problem and takes no picture; it
  is not a run of every scene.
- `marketplace/screenshots/` has to be a folder of the project. A symbolic link in its place, or
  in place of a picture's name, is a problem: nothing is written or removed through a link.
- It needs Playwright in the project; a package from the generator has it. When Playwright or its
  browser is missing, the command exits with code 2 and prints the commands that install it: run
  them, then run it again.
- `--json` answers `{ version, ok, sort, url, started, shots, removed, sheet, problems }`. Each
  shot has its `file`, `listing` (the name the listing and the page text use), `scene`, `size`,
  `dark`, `width`, `height`, `bytes` and `problems`. `ok` is false while any problem is left,
  and the command then exits with code 1.

## Look at the sheet

`--sheet` writes one overview picture of the pictures taken, each with its file name and
caption, and prints its path (`sheet` in the `--json` answer). Open it and look before you go on:
a check passes while a caption is cut off, a list is empty or a dialog covers the feature. Look
for:

- the feature itself, not an empty page or a loading state;
- text that is cut off or overlaps on `phone`;
- a dark picture that is really dark;
- a leftover toast, cursor or tooltip;
- anything that looks like a real person, mail address or key.

## Sample data

A picture of an empty list sells nothing. Fill the plugin's service when the playground starts
(`playground/src/setup.ts`), with made-up data that looks like real use: a handful of entries
with plausible names and numbers. Never real names, mail addresses, customer data or keys. What
a step can do in a few clicks (open a dialog, apply a discount) belongs in `steps`; everything
else is sample data.

## Cover and icon

No command makes them yet; make both by hand.

- **Cover**: `marketplace/cover.png`, twice as wide as it is high (2:1) and at least 1280 × 640.
  Export it at 2560 × 1280 (1280 × 640 at scale 2). Cards show it at a small size, so keep it
  simple: the item's title and its first picture are enough.
- **Icon**: `marketplace/icon.svg`, a square SVG (a square `viewBox`): one glyph on a tile, two
  colours, no text. Without it cards and the item page show a letter.
