# perf. post studio

A mobile-first tool for making perf.-branded Instagram carousel posts (1080 × 1080 slides) plus a caption written by Claude.
Only people with an account can sign in.

- **Single perfume:** name, photos, Fragrantica link and an optional price. Slides: the main photo with the price, a stats slide,
  then one slide per extra photo.
- **Perfume set:** a set name, a photo of the opened set and an optional price, then any number of fragrances (each with its own
  name, photos and link). Slides: the opened set with the price, then each fragrance without a price — either as one
  combined slide (photo + key stats, the default) or as a photo slide plus a full stats slide.
- **Photos** are rotated the right way up and resized when added. Cut-out PNGs (transparent background) and photos on a plain
  white background are trimmed to the product and placed straight into the arch. Other photos are shown on a rounded card.
  A perfume with no photo uses its Fragrantica bottle photo (fetched through the server from fimgs.net, from the id in the link).
- **Instagram grid:** the profile grid crops posts to 3:4 (the middle 810 px of 1080), so the logo, price and tag on the first
  slide stay inside x 165–915.
- **Stats** (accords, notes pyramid, longevity, projection, seasons, day/night) are drawn in perf.'s own design and words. No
  Fragrantica name, logo, icons or text appear on the slides (only its bottle photo, when you add none). Every stat can be checked and edited before posting.
- **Note images:** every note on the stats slide gets a perf.-styled line icon for its family (citrus, floral, woody,
  spicy, gourmand, fruity, green, aquatic, amber, musk, leather and smoke). In *Check / edit stats → Note images*, upload a
  photo for any note. That photo then replaces the icon on every future post.
- **Captions** come from Claude (`claude-opus-5-5`) and can be edited and copied.
- **Video:** *Make video* animates the slides into one MP4 (the arch rises, the bottle lands, the price pops, the bars and
  meters fill, the notes appear), as a 9:16 Reel or a square video. It's made on the phone, frame by frame (WebCodecs via
  `mediabunny`, in `src/video.ts`); browsers without WebCodecs record it live instead. There's no sound: add music in Instagram.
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

## Photos

The app doesn't remove backgrounds. For the cleanest slides, cut the bottle out first (for example with iPhone Photos:
press and hold the product → *Copy* or *Share* → save it as an image), then add that PNG. Photos with a background still
work: plain white backgrounds go straight into the arch, others are shown on a rounded card. Without a photo, the
Fragrantica bottle photo is used; note it's Fragrantica's image, so upload your own when you can.

## Files

| Where | What |
| --- | --- |
| `src/render.ts` | Draws the slides (canvas): colors, fonts, arch, layouts |
| `src/Studio.tsx` | The editor screen |
| `server/auth.js`, `server/users-cli.js` | Sign-in and accounts |
| `server/stats.js`, `scripts/build-stats-index.js` | Stats lookup and index builder |
| `server/photos.js` | Photo preparation (rotate, resize, cut-out / white / photo) and the Fragrantica photo fallback |
| `server/caption.js` | Claude caption prompt and call |
| `src/notes.ts`, `server/notes.js` | Note icons (by family) and uploaded note photos |
| `Dockerfile`, `docker-compose.prod.yml`, `deploy/` | Production setup (see DEPLOY.md) |
