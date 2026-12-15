# ClaimTrack admin guide

For the person who installs and looks after ClaimTrack at a hospital. Commands are run in a terminal
inside the `claimtrack` folder.

## 1. What you need

- A PC that stays on during working hours, with 2 GB RAM or more. Windows with Docker Desktop, or Ubuntu
  with Docker Engine.
- [Git](https://git-scm.com).
- The PC's clock set correctly. Deadlines are counted from it, and times are shown in India time.

## 2. Install

```sh
git clone https://github.com/Vikash-Prajapat-official/claimtrack claimtrack
cd claimtrack
cp .env.example .env
```

Open `.env` in a text editor and set:

| Setting | What to put |
| --- | --- |
| `POSTGRES_PASSWORD` | A long password, letters and digits only |
| `AUTH_SECRET` | 32 random bytes: run `openssl rand -base64 32` (Git Bash has it) |
| `BACKUP_PASSPHRASE` | A long phrase. **Write it down and keep it away from this PC.** Without it no backup can be opened |
| `APP_URL` | The address staff will type, such as `http://192.168.1.10:3009` |
| `RETENTION_DAYS` | Days after closing before patient details are erased (default 730) |

Leave `DEMO_MODE=false`. Then start it. The first start takes several minutes:

```sh
docker compose up -d
docker compose ps
```

`app` and `db` should show `healthy`.

## 3. First setup

For real use, create an empty hospital with one admin. **Do not run the seed command**: it adds invented
claims that cannot be removed from the history.

```sh
docker compose exec app npm run setup -- "Your Hospital Name" "Admin Name" 9876543210
```

It prints a password once. Open ClaimTrack, log in, and go to **Users** to set your own password. Then:

1. **Insurers and TPAs:** add each one you work with, with its two deadlines and a contact.
2. **Deadlines and checklist:** check the defaults, the amber warning level, whether a query stops the
   clock, and the list of documents. Confirm with your insurance desk that these match how they work.
3. **Reason codes:** add the query, rejection and deduction reasons your desk actually sees.
4. **Users:** one login for each person. Do not share logins: the audit log records who did what.

| Role | Can |
| --- | --- |
| Insurance desk | Create claims, record requests and replies, handle documents, see the board |
| Billing | Create claims, record requests, replies and the final bill, and record payments |
| Manager | See claims, the board and reports |
| Admin | Insurers, settings, users, patient data requests, audit log, reports. **Cannot open claims** |

A person who is both admin and desk needs two logins with two phone numbers.

### If you already loaded the sample data

This **deletes everything** in ClaimTrack, including documents, so only do it before real use:

```sh
docker compose down -v
docker compose up -d
```

Then run the setup command above.

## 4. Using it from other PCs

1. Give the server PC a fixed IP address in your router.
2. On Windows, allow incoming TCP port 3009 for **private** networks only in Windows Firewall.
3. Set `APP_URL` in `.env` to `http://THAT-IP:3009` and run `docker compose up -d`.

Never forward this port to the internet.

In Docker Desktop, turn on **Start Docker Desktop when you sign in**, or ClaimTrack stays off after a
restart until someone starts it.

## 5. HTTPS (recommended)

Over plain `http://`, passwords and patient details cross your network unencrypted, and the app cannot be
installed on phones. To add HTTPS, create these two files in the `claimtrack` folder, replacing
`192.168.1.10` with your server's address.

`Caddyfile`:

```
{
	default_sni 192.168.1.10
}
https://192.168.1.10 {
	tls internal
	reverse_proxy app:3009
}
```

`docker-compose.override.yml`:

```yaml
services:
  app:
    ports: !override
      - "127.0.0.1:3009:3009"
  https:
    image: caddy:2-alpine
    restart: unless-stopped
    depends_on: [app]
    ports: ["443:443"]
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy-data:/data

volumes:
  caddy-data:
```

Set `APP_URL=https://192.168.1.10` in `.env`, allow port 443 in the firewall instead of 3009, and run
`docker compose up -d`.

The certificate is made by your own server, so each PC and phone must be told to trust it, once. Copy it
out with:

```sh
docker compose cp https:/data/caddy/pki/authorities/local/root.crt ./claimtrack-root.crt
```

On Windows, double-click the file, choose **Install Certificate**, **Local Machine**, then **Trusted Root
Certification Authorities**.

## 6. Backups

One encrypted file, holding the database and the documents, is written to the `backups` folder at start
and every night at 2 a.m. India time. Files are kept 14 days.

- **Copy them off this PC** to a USB drive or another computer, at least weekly. A backup on the same disk
  is lost with the disk.
- Check now and then: `docker compose ps` should show `backup` as `healthy`.
- Take one now: `docker compose exec backup backup.sh once`

### Restore

Restoring **replaces** the current database. The name of each file is the date and time it was made (UTC):
pick the newest one from **before** the problem.

```sh
docker compose stop app
docker compose exec backup restore.sh claimtrack-YYYYMMDD-HHMMSS.tar.gpg --yes
docker compose start app
```

On a new PC: install as in section 2 with the **same** `BACKUP_PASSPHRASE`, start it, copy the backup file
into `backups`, then restore. Practise this once before you need it.

## 7. Updating

Take a backup, then update:

```sh
docker compose exec backup backup.sh once
git pull
docker compose up -d --build
```

Database changes are applied automatically.

## 8. Patient data

- Tell patients their details are recorded for the claim; the new claim form asks you to confirm it.
- **Patient data** (Admin) exports or erases one patient's details on request. Close their claims first.
- Do not write names or other patient details in claim history notes. History is permanent.
- Erased details remain in backups until those age out after 14 days.
- Under the Digital Personal Data Protection Act 2023 the hospital is responsible for this data. ClaimTrack
  provides tools; it does not make you compliant by itself. Ask your own adviser.

## 9. When something goes wrong

| Problem | Do this |
| --- | --- |
| Page does not open | `docker compose ps`, then `docker compose logs app` |
| "Too many attempts" at login | Wait 15 minutes |
| Staff forgot their password | Admin: **Users**, open the person, set a new password |
| Admin forgot their password | `docker compose exec app npm run reset-password -- 9876543210` |
| Log in works on the server but not other PCs | `APP_URL` must match what staff type, `http` or `https` included |
| `backup` is unhealthy | `docker compose logs backup`; usually `BACKUP_PASSPHRASE` is not set |
| Countdowns look wrong | Check the server PC's date and time |
