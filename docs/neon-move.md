# Moving Qyka's live database from Render to Neon

Only the **database** moves. The backend (`qyka`) and the worker (`qyka-worker`) stay on Render: they need a server, and Neon only replaces the database.

- Neon project `jolly-wind-54975517`, branch `br-sparkling-water-bgbrof8c`, database `neondb` (Frankfurt, Postgres 18)
- Expected pause: about 15 to 30 minutes, at a quiet hour. Orders can't be placed during it.

## Before the day

1. **Put Neon on the Launch plan** (Billing > Change plan) and set a spending limit. The Free plan gives 100 compute hours a month. Our worker checks the database every 10 seconds, so Neon never sleeps and uses about 182 a month at the smallest size. On Free it would be **switched off after roughly 16 days**.
   Launch costs about $19 a month for that, plus $0.35 per GB stored, and more when the database is busy.
2. In Neon: set the history window to 7 days, turn on scheduled snapshots, and turn off "scale to zero".
3. **Reset the `neondb_owner` password** (the first one was shown in a chat).
4. Push the backend changes that go with this file, and check `https://qyka.onrender.com/health/ready` says ok.
5. Check the last nightly backup worked.

## The switch

1. Suspend `qyka`, `qyka-worker` and `qyka-backup` in Render. Nothing can write to the old database now.
2. In the Render database, allow this computer's IP address for a moment (Networking > Access control).
3. Copy the old database out, keep that file safe, and load it into Neon (this replaces the empty test tables).
4. Compare the number of rows in every table, old against new. They must all match, along with the total of wallet balances and the migration version. **If anything differs, stop and use "Going back".**
5. Change `DATABASE_URL` to Neon's direct address (the one without `-pooler`) on `qyka`, `qyka-worker` and `qyka-backup`.
   In `render.yaml`, change those three from `fromDatabase` to `sync: false` in the same go, or the next blueprint sync points them back at Render.
6. Resume `qyka`. When `/health/ready` says ok, sign in, open an old order and check a wallet. Then resume the worker and the backup, and run the backup once by hand.
7. Remove the IP address allowed in step 2.

## Going back

- **Before real customers use it again:** put the old `DATABASE_URL` back and resume. Nothing is lost, because the old database was never changed.
- **After new orders have come in:** those orders exist only in Neon. Pause again and copy Neon back to Render first.

## Afterwards

Keep the Render database, untouched, for **two weeks**. Then take one last encrypted copy and delete it. Deleting it is what stops its cost.
Staging keeps its own small Render database unless we decide to move that too.
