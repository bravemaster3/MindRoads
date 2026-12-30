# Put the hub online with Coolify

You need a server that Coolify can reach (see [the memory](#8-how-much-memory)), a domain, and a Google or GitHub account to set up signing in. Mails are optional.

## 1. The first time

1. Point the domain, for example `roads.example.org`, at the server (an A record).
2. In Coolify: **New resource**, then this Git repository and the branch.
3. Build pack: **Docker Compose**. Base directory: `/infra`. Compose location: `/compose.yaml`. Coolify reads the paths in the file from the base directory, so `/` does not work.
4. Domains: for the service **hub**, enter `https://roads.example.org:3000`. The number at the end tells Coolify which door of the container to use. Visitors do not see it. Give no domain to the other services.
5. Environment variables. Coolify stops when a required one is empty:

   | Name                                       | Value                                                                               |
   | ------------------------------------------ | ----------------------------------------------------------------------------------- |
   | `HUB_URL`                                  | `https://roads.example.org`, without the number and without a slash at the end      |
   | `CONTACT_NAME`, `CONTACT_EMAIL`            | who runs the hub, shown on the page about privacy                                   |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | signing in with Google, see part 2                                                  |
   | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | signing in with GitHub, see part 2. One of the two is enough                        |
   | `MODERATORS`                               | your own address, so that you see the page for reports                              |
   | `SMTP_URL`, `MAIL_FROM`, `MAIL_SERVICE`    | mails, see part 3. Without them the hub works and sends none                        |
   | `BACKUP_KEY`                               | a long secret. **Keep a copy outside the server.** Without it no backup can be read |

   Everything else is explained in [`infra/.env.example`](../../infra/.env.example). Coolify makes the password of the database and the secret for sessions itself.

6. **Deploy.** Then open the domain and sign in with your own address.

## 2. Signing in with Google and GitHub

Both are free. The address to give back to must match exactly.

- **Google:** in the [Google Cloud console](https://console.cloud.google.com/auth/clients), make an OAuth client of the kind "Web application". Authorised redirect address: `https://roads.example.org/api/auth/callback/google`. Fill in the consent screen and publish it, or only test accounts can sign in.
- **GitHub:** under [Settings, Developer settings, OAuth Apps](https://github.com/settings/developers), make a new app. Callback address: `https://roads.example.org/api/auth/callback/github`.

Copy the id and the secret of each into the environment variables. People sign in without a mail from you, so this never uses up the mails of part 3.

## 3. Mails with Resend

Mails tell people about replies and suggested improvements. [Resend](https://resend.com) sends 100 a day and 3,000 a month for free. Any other service that speaks SMTP works too.

1. Add your domain at Resend and enter the DNS records that it shows. Wait until it says verified.
2. Make a key that may only send.
3. `SMTP_URL` is `smtps://resend:YOUR_KEY@smtp.resend.com:465`, `MAIL_FROM` is for example `Mindroads <hello@roads.example.org>`, and `MAIL_SERVICE` is `Resend`, which is then named on the page about privacy.

The hub stops at 90 mails a day (`MAIL_PER_DAY`) and sends the rest the next day.

## 4. Backups in a second place

Every night at 02:30 UTC the hub makes one encrypted file with the database and all content. Without more settings it stays on the same server, and is lost together with it. Create a bucket at any provider that speaks S3 and set `BACKUP_S3_URL`, `BACKUP_S3_KEY` and `BACKUP_S3_SECRET`.

One at once: open the terminal of the service `backup` in Coolify and run `backup.sh now`.

## 5. A new version, and going back

A push to the branch deploys it, if that is switched on in Coolify. The database is changed first, by the service `migrate`, and only then does the new hub start. If `migrate` fails, the old data is untouched: read its log.

To go back, choose the earlier deployment in Coolify and deploy it again. Changes to the database are made so that the version before still works with them.

## 6. Put a backup back

Only into an empty hub. The script refuses to write over one that is in use.

1. Deploy as above on the new server, with the **same** `BACKUP_KEY`. Do not sign in yet.
2. Copy the backup file into the volume `backups`, for example with `docker cp FILE CONTAINER:/backups/`.
3. In the terminal of `backup`: `restore.sh /backups/FILE`. Then restart `hub`.

## 7. Without Coolify

Copy `infra/.env.example` to `infra/.env` and fill it in, also the two secrets at its end. Then, in the folder `infra`:

```sh
docker compose --env-file .env -f compose.yaml -f compose.caddy.yaml up -d --build
```

## 8. How much memory

Measured on 30 December 2026, with a course of 72 lessons and 20 visitors who clicked without a pause:

| Part                                       | At rest | Busy         | Limit  |
| ------------------------------------------ | ------- | ------------ | ------ |
| hub                                        | 57 MB   | 146 MB       | 384 MB |
| postgres                                   | 64 MB   | 88 MB        | 256 MB |
| backup                                     | 2 MB    | not measured | 128 MB |
| building a new version, less than a minute |         | 1 GB         |        |

So 1.5 GB that is free is enough. The build is the heaviest moment. Some swap helps there.

Search that finds a French roadmap for an English question needs about 500 MB more, so it is off. To use it, set `SEARCH_ACROSS_LANGUAGES=true` and `HUB_MEMORY=1g`.

## 9. A server that already has a Caddy or nginx

Only one program can use the ports 80 and 443. In Coolify, open the server, then **Proxy**, and choose **Custom (None)**. Give the service **hub** no domain in step 4 of part 1. The hub answers on `127.0.0.1:3100`, which nobody outside can reach. Change the number with `HUB_PORT`.

Add this to `/etc/caddy/Caddyfile`, below what is there, and run `sudo systemctl reload caddy`:

```
roads.example.org {
    reverse_proxy 127.0.0.1:3100
}
```

## Tried and not tried

`pnpm check:deploy` builds the images, starts everything, shares a roadmap, makes a backup and puts it into a second, empty set. Not tried yet: a real Coolify server, signing in with Google and GitHub, real mail, a real S3 bucket, and Caddy with a real domain.
