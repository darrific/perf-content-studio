# perf. post studio

A mobile-first tool for making perf.-branded Instagram carousel posts (1080 × 1080 slides) plus a caption written by Claude.
Only people with an account can sign in.

- **Single perfume:** name, photos, Fragrantica link and an optional price. Slides: the main photo with the price, a stats slide,
  then one slide per extra photo.
- **Perfume set:** a set name, a photo of the opened set and an optional price, then any number of fragrances (each with its own
  name, photos and link). Slides: the opened set with the price, then each fragrance's photo and stats slides, without a price.
- **Backgrounds** are removed on the server when a photo is added. Photos that already have a transparent background are kept as
  they are. Each photo has a *Keep background* / *Remove background* switch.
- **Stats** (accords, notes pyramid, longevity, projection, seasons, day/night) are drawn in perf.'s own design and words. No
  Fragrantica name, logo, icons, photos or text appear on the slides. Every stat can be checked and edited before posting.
- **Note images:** every note on the stats slide gets a perf.-styled line icon for its family (citrus, floral, woody,
  spicy, gourmand, fruity, green, aquatic, amber, musk, leather and smoke). In *Check / edit stats → Note images*, upload a
  photo for any note (its background is removed automatically). That photo then replaces the icon on every future post.
- **Captions** come from Claude (`claude-opus-5-5`) and can be edited and copied.
- **Exporting:** on a phone, *Share / save* opens the share sheet with every slide (*Save images* puts them in Photos). On a
  computer, *Download* saves the PNGs.

## Run it

```bash
npm install
cp .env.example .env               # set SESSION_SECRET and ANTHROPIC_API_KEY
npm run build-stats -- /path/to/perfumes.jsonl   # once; see "Stats" below
npm run add-user -- yourname       # asks for a password (12+ characters)
npm run dev                        # http://localhost:5180
```

Production: see **[DEPLOY.md](DEPLOY.md)** (Docker behind the shared Caddy on the Droplet, at studio.iloveperf.com).

## Accounts

| Command | What it does |
| --- | --- |
| `npm run add-user -- name` | Add someone, or change their password |
| `npm run remove-user -- name` | Remove someone (their sessions end immediately) |
| `npm run list-users` | List accounts |

Accounts are kept in `data/users.json` (scrypt password hashes, never plain passwords). Sessions are signed HttpOnly,
SameSite=Strict cookies that last 7 days. An address is locked out for 15 minutes after 8 wrong passwords. Every API route
except sign-in needs a session.

## Stats

Fragrantica blocks automated requests, and the Internet Archive doesn't serve its pages either. So stats come from a local
index of the Kaggle *Fragrantica Perfumes* dataset (`ledecanteur/fragrantica-perfumes`, about 140k perfumes), looked up by
the ID at the end of the link (`…/Sauvage-31861.html` → 31861).

```bash
kaggle datasets download ledecanteur/fragrantica-perfumes -f perfumes.jsonl
npm run build-stats -- perfumes.jsonl      # writes data/stats/ (~80 MB)
```

Without a path, it reads `../perf-web-v2/data/kaggle/perfumes.jsonl`. Perfumes released after the dataset was made aren't in
it. For those, the app fills in the name and brand from the link and opens the stats editor so they can be typed in. Re-run
`build-stats` with a newer copy of the dataset to pick up new releases.

## Background removal

Background removal uses `@imgly/background-removal-node`. Its model ships inside the package and runs on this server, so photos
aren't sent to anyone else. The server uses the *small* model (about 2.5 s a photo, about 1 GB of RAM) and loads it at startup.
`CUTOUT_MODEL=medium` gives slightly cleaner edges, but it was far too slow and memory-hungry for a small server in testing. The library is
**AGPL-3.0** licensed, which is fine for an internal tool. If you ever offer this app to people outside the business, you must
also offer them its source code, or switch to a different background remover.

## Files

| Where | What |
| --- | --- |
| `src/render.ts` | Draws the slides (canvas): colors, fonts, arch, layouts |
| `src/Studio.tsx` | The editor screen |
| `server/auth.js`, `server/users-cli.js` | Sign-in and accounts |
| `server/stats.js`, `scripts/build-stats-index.js` | Stats lookup and index builder |
| `server/cutout.js` | Background removal |
| `server/caption.js` | Claude caption prompt and call |
| `src/notes.ts`, `server/notes.js` | Note icons (by family) and uploaded note photos |
| `Dockerfile`, `docker-compose.prod.yml`, `deploy/` | Production setup (see DEPLOY.md) |
