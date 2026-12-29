# Winner Finder on Windows

Keep your existing project folder and its hidden .data folder together. Close Winner Finder before updating. Never copy an empty database over an existing one.

## Back up first

With the app stopped, run `node backup.mjs --offline` in the project folder. This copies the default .data/db into a new folder in .data and verifies every copied file. Keep the copy and its matching JSON file somewhere private on another drive. This is a local database backup, not an import file for Neon. Do not upload private data or secrets to GitHub.

## Start

Use Node.js 24 and double-click Start-Winner-Finder.cmd. Keep the window open. The launcher checks once a minute and starts a refresh once per day from 06:00 UTC onwards. If the computer is off, it can catch up when started later that day. Click Refresh any time to run it again. Closing the browser is fine. Closing the server stops the scan. The local app listens on this computer only.

A new installation has saved examples. Check the time, successful shop count and dates before buying. Refresh compares ranks with the previous read. Gone means a product left the best-seller list. A failed page does not prove a product disappeared. The app tries up to two linked Moroccan shops in each run. Discovery depends on links the shops publish. Disable unwanted shops under Stores.

Top 10 today uses recent evidence, gives local prices priority and can show fewer than ten products. The supplier limit is before ads. Leave room for your ad cost. Morocco Lab is optional.

## Online status

The existing Vercel cron schedule is 06:00 UTC. The server can keep working after the page closes, subject to the host time limit. A timed-out job is marked interrupted after five minutes. Check hosting terms for commercial use before deploying. This branch does not move any database or create a hosting account.

## Move an existing local database to Neon Free

Use a fresh, empty Neon Free database. Do this before starting the app with cloud settings. Never send a connection string or password in chat. Do not use a paid plan.

1. Close Winner Finder. Keep the existing .data/db folder in place. Use Node.js 24 with the project dependencies installed.
2. Save the Neon connection string as DATABASE_URL and your private app password as APP_PASSWORD in the ignored .env.local file on your computer. Keep the file out of Git and screenshots. Use the direct Neon endpoint.
3. Run `node --env-file=.env.local transfer.mjs --offline` from this folder. The command makes a verified local backup, opens a separate working copy and imports into an empty public schema in one transaction. It checks row counts before commit. Login failures are excluded. Keep the private .data folder safe, including the backup and working copy.
4. Only after the counts are confirmed, start Winner Finder. Check your notes, studies and shortlist. Never retry into a populated database. If a connection drops during commit, inspect the destination first.
5. To return to the original local data, close the server and remove the database setting from the local environment. Changes made online are separate and do not sync back.

Cloud storage does not host the website. The Windows launcher still needs to run for daily updates.

## Netlify Free option

Use a Free team and a production site connected to the GitHub branch containing these changes. Use Node.js 24, the Next.js framework preset and the default netlify/functions directory. Disable branch and preview deployments before entering DATABASE_URL, APP_PASSWORD and CRON_SECRET privately in site settings. Set WINNER_HOSTED=1 for hosted use. URL must be the site's own trusted HTTPS origin. Do not share production secrets with previews. Confirm the free plan before deployment.

The scheduled function calls the protected cron route at 06:00 UTC and manual Refresh uses the same background worker. Check the function logs, run twice and verify shop results before relying on the schedule. The Free usage limit can pause the site.
