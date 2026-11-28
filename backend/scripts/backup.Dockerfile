# The image behind the `qyka-backup` cron job (render.yaml). Built from backend/scripts/.
# postgres:16 so pg_dump matches the server's version; age for the encryption; aws-cli to
# talk to any S3-compatible bucket; curl for the "backup happened" ping.
FROM postgres:16-alpine
RUN apk add --no-cache age aws-cli curl
COPY backup_db.sh restore_db.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup_db.sh /usr/local/bin/restore_db.sh
# (the base image's entrypoint would start a database server)
ENTRYPOINT ["/usr/local/bin/backup_db.sh"]
