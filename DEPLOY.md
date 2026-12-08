# Deploying perf. post studio (Docker + shared Caddy)

The studio runs as **one container** (`perf_studio`: editor, API, background removal and Claude captions) behind the
shared Caddy on the Droplet, in the same layout as the catalog site:

```
/opt/
  caddy/          ← shared HTTPS reverse proxy (shared_caddy), already set up
  perf/           ← the catalog site (perf_web on perf_net)
  perf-studio/    ← this project
       perf_studio        on perf_studio_net  (shared_caddy ↔ studio)
       perf_studio_state  volume              (accounts + note photos)
```

No ports are published on the host. Caddy reaches the app as `perf_studio:8080`.

| File | What |
| --- | --- |
| `Dockerfile` | Builds the editor and runs `node server/index.js` as a non-root user, with a health check. |
| `docker-compose.prod.yml` | The `perf_studio` service, the `perf_studio_state` volume and the `perf_studio_net` network. |
| `deploy/perf-studio.caddy` | The block to add to `/opt/caddy/Caddyfile`. |
| `deploy/rsync-exclude` | Keeps secrets, local accounts and build output off the server. |

The address is **https://studio.iloveperf.com**. To use another name, change the first line of
`deploy/perf-studio.caddy`. Below, replace `<droplet-ip>` with the Droplet's IP address.

**Memory:** background removal keeps about 1 GB in memory, and the container is capped at 1.5 GB. Together with
the catalog site and Caddy, the Droplet needs **at least 2 GB of RAM**. On a 1 GB Droplet, resize it first
(DigitalOcean → Droplet → Resize) or add swap.

---

## First deploy

### 1. DNS

At your DNS provider, add:

| Type | Name | Value |
| --- | --- | --- |
| A | `studio` | `<droplet-ip>` |

Do this first. Caddy can only get the HTTPS certificate once the name points at the Droplet.

### 2. Build the stats index (on your Mac, once)

The stats come from `data/stats/`. It's already built if you ran `npm run build-stats` (check that `data/stats/meta.json`
exists). If not:

```bash
cd ~/Desktop/Projects/perf-content-generator
npm run build-stats
```

### 3. Upload the project (from your Mac)

```bash
cd ~/Desktop/Projects/perf-content-generator
ssh root@<droplet-ip> "mkdir -p /opt/perf-studio"
rsync -avz --exclude-from=deploy/rsync-exclude ./ root@<droplet-ip>:/opt/perf-studio/
```

The first upload is about 80 MB, mostly the stats index. Later uploads only send what changed.

### 4. Create the server's `.env` (on the Droplet)

```bash
ssh root@<droplet-ip>
cd /opt/perf-studio
cp .env.example .env
nano .env
```

Set:

```
SESSION_SECRET=…          # paste the output of: openssl rand -hex 32
ANTHROPIC_API_KEY=…       # from console.anthropic.com → API keys (used for captions)
```

Leave `PORT`, `USERS_FILE`, `NOTES_DIR` and `TRUST_PROXY` alone, because `docker-compose.prod.yml` sets them. Then:

```bash
chmod 600 .env
```

### 5. Start the studio

```bash
cd /opt/perf-studio
docker compose -f docker-compose.prod.yml up -d --build
docker ps --filter name=perf_studio      # wait for "(healthy)", about 30 seconds
docker logs perf_studio                  # should end with "[cutout] small model ready"
```

The first build takes a few minutes. This also creates the `perf_studio_net` network.

### 6. Add the people who may sign in

```bash
docker exec -it perf_studio node server/users-cli.js add yourname
```

Type a password (12+ characters) twice. Repeat for each person. Accounts are kept in the `perf_studio_state` volume, so
rebuilds don't touch them.

### 7. Connect the shared Caddy

Add the network to `/opt/caddy/docker-compose.yml`:

```yaml
services:
  caddy:
    networks:
      - oem_net
      - perf_net
      - perf_studio_net     # ← add
networks:
  oem_net:
    external: true
  perf_net:
    external: true
  perf_studio_net:          # ← add
    external: true
```

Append the site block, then restart Caddy so it joins the network and loads the block:

```bash
cat /opt/perf-studio/deploy/perf-studio.caddy >> /opt/caddy/Caddyfile
cd /opt/caddy && docker compose up -d --force-recreate
docker compose logs -f           # watch for "certificate obtained successfully", then Ctrl-C
```

### 8. Check it

Open **https://studio.iloveperf.com** on your phone, sign in, and make a test post:

- add a photo (its background should disappear in a few seconds),
- paste a Fragrantica link (the stats should appear),
- tap *Write caption with Claude*.

---

## Updating after a change

From your Mac:

```bash
cd ~/Desktop/Projects/perf-content-generator
rsync -avz --exclude-from=deploy/rsync-exclude ./ root@<droplet-ip>:/opt/perf-studio/
ssh root@<droplet-ip> "cd /opt/perf-studio && docker compose -f docker-compose.prod.yml up -d --build"
```

Accounts and note photos live in the `perf_studio_state` volume and are never overwritten by a deploy. To refresh the
stats for newer releases, run `npm run build-stats` with a newer copy of the dataset, then deploy as above.

## Day to day

```bash
cd /opt/perf-studio
docker compose -f docker-compose.prod.yml logs -f              # app logs
docker compose -f docker-compose.prod.yml restart              # restart
docker exec -it perf_studio node server/users-cli.js add name     # add someone / change a password
docker exec perf_studio node server/users-cli.js remove name      # remove someone (signs them out at once)
docker exec perf_studio node server/users-cli.js list             # who has access
```

## Backups

Accounts and note photos are in the `perf_studio_state` volume:

```bash
mkdir -p /opt/backups
docker run --rm -v perf_studio_state:/s:ro -v /opt/backups:/b alpine \
  tar czf /b/perf-studio-$(date +%F).tar.gz -C /s .
```

Add it to root's crontab (`crontab -e`) next to the catalog's backup, e.g. `40 3 * * * <the command>`.

Restore:

```bash
cd /opt/perf-studio && docker compose -f docker-compose.prod.yml stop
docker run --rm -v perf_studio_state:/s -v /opt/backups:/b alpine \
  sh -c "tar xzf /b/perf-studio-YYYY-MM-DD.tar.gz -C /s && chown -R 1000:1000 /s"
docker compose -f docker-compose.prod.yml start
```

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Caddy shows 502 | `docker ps`: is `perf_studio` up and healthy? Is `perf_studio_net` in Caddy's compose file, and was Caddy recreated? |
| No HTTPS certificate | DNS points at the Droplet (`dig +short studio.iloveperf.com`), and ports 80/443 are open in the firewall. |
| "No accounts are set up yet" | Add one (step 6). |
| Signed out after every deploy | `SESSION_SECRET` isn't set in `.env`. |
| "Too many attempts" | 8 wrong passwords lock that address for 15 minutes (or restart the container). |
| Caption: "API key is missing or invalid" | Set `ANTHROPIC_API_KEY` in `.env`, then `docker compose -f docker-compose.prod.yml up -d`. |
| Background removal very slow, or the container restarts | Memory: `docker stats perf_studio`. The Droplet needs 2 GB+ of RAM (see the top of this page). |
| "This perfume isn't in the stats index" | It's newer than the dataset. Fill the stats in by hand, or rebuild the index from a newer dataset. |
