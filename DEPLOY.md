# Deploying DailyBuddy on Render

## Prepare the service

Use the existing Render web service if one is already connected to this repository. Check its auto-deploy settings before pushing. Back up any data on that service before a restart or redeploy. A local laptop snapshot does not include data on Render.

1. Connect the GitHub branch containing these files. Choose Python, with the repository root as the working directory.
2. Set the build command to `bash build.sh`, the start command to `bash start.sh`, and the health check path to `/health/`. The free service runs migrations at the end of the build. Restarts and idle wake-ups start Gunicorn directly. The build needs access to the target database. Use a separate database for preview builds.
   Keep migrations compatible with the previous version because it can still serve traffic during a build. Rolling back code does not undo database changes. On a paid service, move the migration command from the build to the pre-deploy step.
3. Choose a persistent PostgreSQL database. For Render Postgres use the internal URL in the same region. For Neon use the provider's TLS-enabled connection string. Never paste database URLs into Git or support screenshots.
4. Set the following values in the Render Environment panel before deploying.

| Variable | Value |
|---|---|
| DJANGO_SECRET_KEY | Generate a unique random value of at least 50 characters and keep it stable across deployments. |
| DATABASE_URL | PostgreSQL connection string with TLS. |
| DJANGO_DEBUG | False. Render detection also forces debug off. |
| DJANGO_ALLOWED_HOSTS | Optional comma-separated custom hostnames without schemes. Render supplies its own hostname automatically. |

The app trusts Render's HTTPS proxy header only on Render. HSTS is initially one hour. Django reports W005 and W021 because subdomain coverage and preload are intentionally off. Review domain ownership and HTTPS coverage before enabling either.

## Storage and optional services

Profile pictures are private thumbnails in PostgreSQL. Menu uploads in production require a private S3-compatible bucket. Block public access, use a dedicated credential limited to the dailybuddy/ prefix with object read/write and required list permissions, and set these environment variables.

- AWS_STORAGE_BUCKET_NAME
- AWS_S3_REGION_NAME
- AWS_ACCESS_KEY_ID
- AWS_SECRET_ACCESS_KEY
- AWS_S3_ENDPOINT_URL for a compatible provider using its HTTPS endpoint

Leave bucket settings unset to use manual menu entry only. Enable versioning and retention on the bucket. Keep the bucket private and test photo downloads as a member and an unrelated user.

OPENAI_API_KEY enables menu extraction and GEMINI_API_KEY enables nutrition estimates and plate scans. These optional services transmit submitted data and may incur costs. Use freshly issued keys with usage limits. Leave them off until public access and spending controls have been reviewed.

## Data and recovery

A fresh deployment starts with empty accounts and seeded nutrition data. Migrations create tables, they do not upload local user records. Do not publish db.sqlite3, .env, logs, media, backups or data exports.

For local development keep DATABASE_URL unset. Run `python backup_local.py` with uploads paused. It makes a timestamped SQLite snapshot, checks integrity and references and copies local media under backups/. Protect that folder like the original database. To restore, stop the local server, preserve the current files separately and copy the selected snapshot's database and media back into the project root.

If moving existing accounts, first rehearse on a fresh, isolated database with permission to transfer the records. Stop writes. With local SQLite settings export the app and users to an ignored file using

```sh
python manage.py dumpdata auth.group auth.user attendance --natural-foreign --exclude attendance.nutritionfood --output backups/transfer.json
```

With the **empty destination** DATABASE_URL configured in a separate environment, run `python manage.py migrate` and `python manage.py loaddata backups/transfer.json`. The seed migration supplies the default nutrition list. Export custom nutrition changes separately if needed. Sessions are excluded, so sign in and claim any guest data you wish to retain before exporting. Copy referenced media files separately under dailybuddy/ using the same relative names. Compare account, workout, meal and menu counts, check login and photo access, then securely dispose of the transfer file. Never load a fixture into a populated service as matching IDs can overwrite data.

For production enable provider-managed recovery and verify retention. Keep independent encrypted exports outside the web service. Schedule the following on a trusted backup host with PostgreSQL tools and credentials supplied by a protected service file. Test restores in a separate empty database.

```sh
pg_dump --format=custom --file="dailybuddy-$(date +%F).dump" --dbname=service=dailybuddy
pg_restore --no-owner --no-privileges --exit-on-error --dbname=service=dailybuddy_restore dailybuddy-YYYY-MM-DD.dump
```

After deployment check /health/, signup, login, styles, private profiles, group membership, editing a workout and progress charts. Verify data survives a redeploy before inviting others.

See [Render Django setup](https://render.com/docs/deploy-django), [Postgres backups](https://render.com/docs/postgresql-backups) and [Django deployment checks](https://docs.djangoproject.com/en/5.2/howto/deployment/checklist/).
