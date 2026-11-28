#!/bin/sh
# Put a backup back into a database. This is the other half of backup_db.sh, and the part
# nobody tries until the bad day, so DO IT ONCE BEFORE LAUNCH, into the staging database.
#
#   CONFIRM=yes restore_db.sh <backup file> <age private key file> <target database url>
#
# It REPLACES what is in the target database (tables are dropped and recreated), so the
# target must be the one you mean: it prints it first and does nothing without CONFIRM=yes.
# To restore an unencrypted test backup, give "-" as the key file.
set -eu

[ $# -eq 3 ] || { echo "usage: CONFIRM=yes $0 <backup file> <age private key file, or -> <target database url>" >&2; exit 2; }
FILE="$1"; KEY="$2"
TARGET=$(printf '%s' "$3" | sed 's#^postgresql+asyncpg://#postgresql://#')
[ -f "$FILE" ] || { echo "no such backup: $FILE" >&2; exit 2; }

SHOWN=$(printf '%s' "$TARGET" | sed 's#//[^@/]*@#//***@#')     # never print the password
echo "This will REPLACE the contents of: $SHOWN"
[ "${CONFIRM:-}" = "yes" ] || { echo "Nothing done. Run again with CONFIRM=yes to go ahead." >&2; exit 1; }

WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
if [ "$KEY" = "-" ]; then cp "$FILE" "$WORK/plain.dump"; else age -d -i "$KEY" -o "$WORK/plain.dump" "$FILE"; fi
pg_restore --list "$WORK/plain.dump" > /dev/null || { echo "that backup can't be read" >&2; exit 1; }
pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --dbname="$TARGET" "$WORK/plain.dump"
echo "Restored. Now check the data (the runbook lists what to look at), then restart the API and worker."
