#!/bin/sh
# A daily, ENCRYPTED copy of the database, stored somewhere that isn't Render.
#
# Runs as the `qyka-backup` cron job (render.yaml). Render's own database backups are the first
# line of defence; this is the second, for the day Render itself is the problem (an account
# lockout, a deleted database, a region outage).
#
# What it does, in order:
#   1. pg_dump the whole database (custom format)
#   2. check the dump is readable (pg_restore --list) BEFORE trusting it
#   3. encrypt it with `age` for a public key. Only the matching PRIVATE key, which lives
#      nowhere on Render, can open it - so a leaked bucket exposes nothing
#   4. upload it to S3-compatible storage (Cloudflare R2, AWS S3...)
#   5. keep the newest 30 daily copies and 12 monthly ones (the 1st of each month); delete the rest
#   6. ping BACKUP_HEARTBEAT_URL (if set), so a monitor can alert when backups STOP arriving
#
# Required: DATABASE_URL, BACKUP_ENCRYPTION_PUBLIC_KEY (age1...),
#           BACKUP_S3_BUCKET, BACKUP_S3_KEY_ID, BACKUP_S3_SECRET
# Optional: BACKUP_S3_ENDPOINT (R2 needs it), BACKUP_S3_REGION (default "auto"), BACKUP_HEARTBEAT_URL
#
# For local testing only:  BACKUP_DEST=dir:/some/folder   (a folder instead of a bucket)
#                          BACKUP_INSECURE_NO_ENCRYPTION=1 (refused unless the destination is a local folder)
#                          BACKUP_STAMP=20261201T020000Z   (pretend it is that moment)
set -eu

log() { printf '%s backup: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() { log "FAILED: $*"; exit 1; }

: "${DATABASE_URL:?DATABASE_URL is not set}"
DEST="${BACKUP_DEST:-s3}"
STAMP="${BACKUP_STAMP:-$(date -u +%Y%m%dT%H%M%SZ)}"
# the app's own URLs carry a driver name pg_dump doesn't know
URL=$(printf '%s' "$DATABASE_URL" | sed 's#^postgresql+asyncpg://#postgresql://#')

case "$DEST" in
  s3)
    : "${BACKUP_S3_BUCKET:?BACKUP_S3_BUCKET is not set}" "${BACKUP_S3_KEY_ID:?BACKUP_S3_KEY_ID is not set}" "${BACKUP_S3_SECRET:?BACKUP_S3_SECRET is not set}"
    export AWS_ACCESS_KEY_ID="$BACKUP_S3_KEY_ID" AWS_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET" AWS_DEFAULT_REGION="${BACKUP_S3_REGION:-auto}"
    EP=""
    [ -z "${BACKUP_S3_ENDPOINT:-}" ] || EP="--endpoint-url $BACKUP_S3_ENDPOINT"
    ;;
  dir:*) DIR="${DEST#dir:}"; mkdir -p "$DIR/daily" "$DIR/monthly" ;;
  *) die "BACKUP_DEST must be 's3' or 'dir:/path'" ;;
esac

if [ "${BACKUP_INSECURE_NO_ENCRYPTION:-}" = "1" ]; then
  case "$DEST" in dir:*) ;; *) die "unencrypted backups are only allowed to a local folder (testing)" ;; esac
  EXT="dump"
  encrypt() { cat; }
else
  : "${BACKUP_ENCRYPTION_PUBLIC_KEY:?BACKUP_ENCRYPTION_PUBLIC_KEY is not set}"
  EXT="dump.age"
  encrypt() { age -r "$BACKUP_ENCRYPTION_PUBLIC_KEY"; }
fi

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT          # the unencrypted dump exists only here, only for these few seconds

NAME="qyka-$STAMP.$EXT"
log "dumping the database"
pg_dump --format=custom --no-owner --no-privileges --file="$WORK/plain.dump" "$URL" || die "pg_dump failed"
pg_restore --list "$WORK/plain.dump" > "$WORK/contents.txt" || die "the dump can't be read back: not uploading it"
TABLES=$(grep -c ' TABLE DATA ' "$WORK/contents.txt" || true)
[ "$TABLES" -gt 0 ] || die "the dump has no table data: not uploading it"

encrypt < "$WORK/plain.dump" > "$WORK/$NAME" || die "encryption failed"
rm -f "$WORK/plain.dump"
SIZE=$(wc -c < "$WORK/$NAME" | tr -d ' ')
[ "$SIZE" -gt 1000 ] || die "the backup is suspiciously small ($SIZE bytes)"
log "dump ok: $TABLES tables, $SIZE bytes after encryption"

put() {   # put <local file> <prefix/>
  case "$DEST" in
    s3) aws s3 cp $EP --only-show-errors "$1" "s3://$BACKUP_S3_BUCKET/$2$NAME" ;;
    dir:*) cp "$1" "$DIR/$2$NAME" ;;
  esac
}
list_keys() {   # list_keys <prefix/>  ->  file names, newest last
  case "$DEST" in
    s3) aws s3 ls $EP "s3://$BACKUP_S3_BUCKET/$1" | awk '{print $4}' | sort ;;
    dir:*) ls "$DIR/$1" 2>/dev/null | sort ;;
  esac
}
delete_key() {   # delete_key <prefix/><name>
  case "$DEST" in
    s3) aws s3 rm $EP --only-show-errors "s3://$BACKUP_S3_BUCKET/$1" ;;
    dir:*) rm -f "$DIR/$1" ;;
  esac
}
prune() {        # prune <prefix/> <how many to keep>
  list_keys "$1" | grep '^qyka-' | sort -r | tail -n +"$(($2 + 1))" | while read -r key; do
    log "removing old backup $1$key"
    delete_key "$1$key"
  done
}

put "$WORK/$NAME" "daily/" || die "upload failed"
# YYYYMM + "01" + T...: the first day of a month also becomes the monthly copy
case "$STAMP" in ??????01T*) put "$WORK/$NAME" "monthly/" || die "monthly copy failed" ;; esac
log "uploaded $NAME"

prune "daily/" 30
prune "monthly/" 12

if [ -n "${BACKUP_HEARTBEAT_URL:-}" ]; then
  curl -fsS -m 10 "$BACKUP_HEARTBEAT_URL" > /dev/null || log "heartbeat ping failed (the backup itself is fine)"
fi
log "done"
