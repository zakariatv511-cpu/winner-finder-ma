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
