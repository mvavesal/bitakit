# Publishing from a CI job

Set this up only when the user asks for it. A CI job that publishes holds a publisher key, and
with `--submit` it hands versions in for review without anyone looking first.

## What exists

- **The key.** A job has no browser, so `npx bitakit login` is not for it. An owner or admin of
  the publisher creates a key on the marketplace's website (Settings › Organization › API keys)
  and stores it as a secret of the repository's CI. The job passes it in the environment variable
  `BITAKIT_MARKETPLACE_TOKEN`. The person creates and stores the key; you never see it.
- **The command.** `npx bitakit publish --yes` asks nothing: it takes the item id of
  `marketplace/listing.json` and hands the version in as a draft. With `--submit` it also hands
  the draft in for review. `--json` prints the answer as data.
- **The order.** The version must be on npm before the marketplace takes it, so the step runs
  after the job's npm release.

There is no generated workflow: you add one step to the release job the repository already has.

## The step

For GitHub Actions, after the step that publishes to npm:

```yaml
- name: Hand in to the BitaKit marketplace
  run: npx bitakit publish --yes --json
  env:
    BITAKIT_MARKETPLACE_TOKEN: ${{ secrets.BITAKIT_MARKETPLACE_TOKEN }}
```

- This hands in a draft. The person looks at the preview and submits it. Add `--submit` only
  when the user wants every release reviewed without that look.
- The key appears only as the secret's name. Never write its value into the workflow, a script,
  an `.env` file that Git tracks or a log.
- Exit code 0 means the hand-in was taken, 1 that something is left to fix; the answer names it.
- Run `npx bitakit marketplace check` in the job before the release, so a version whose page is
  below the standard does not get that far. Its exit code is 0 only when the page is ready.

## Before the first run

- The item needs its id in `marketplace/listing.json`. The first hand-in from a person's
  computer writes it; commit that file.
- The pictures, the cover and the icon are committed: the job hands in what is in the
  `marketplace/` folder and takes no pictures.
- A version that is on the marketplace already hands in only the folder's changed page, or
  nothing.
- When the page was edited on the website and the folder's page changed too, the command stops
  and asks which one stays. A job cannot answer that: the person decides once, with
  `npx bitakit publish --page folder` or `npx bitakit publish --page site`
  ([updating.md](updating.md)).

## What you say to the user

Name the two things only they can do: create the key on the marketplace's website, and store it
as the secret `BITAKIT_MARKETPLACE_TOKEN` in the repository's settings. Then show them the step
you added.
