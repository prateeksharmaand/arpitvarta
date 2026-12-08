#!/bin/bash
# =============================================================
# Move CounselA's data from the GrahVarta VPS to the noushealthcare VPS (run from your Mac).
#
#   bash deploy/copy-data-to-nous.sh
#
# Reads only from the old server (pg_dump + a tar of the uploads volume); nothing there changes.
# On the new server it REPLACES the database and uploads. Then it points stored links at the new
# domain (https://arpitvarta.grahvarta.com -> https://arpitvarta.noushealthcare.online, which also
# serves /uploads). Push tokens are kept: the apps and Firebase project are the same.
# A copy of the dump stays in /opt/arpitvarta/backups on the new server.
# =============================================================
set -euo pipefail

SRC="${SRC:-root@187.127.172.145}"     # GrahVarta VPS (old)
DST="${DST:-root@187.127.135.184}"     # noushealthcare VPS (new)
OLD_URL=https://arpitvarta.grahvarta.com
NEW_URL=https://arpitvarta.noushealthcare.online
TS=$(date +%Y%m%d-%H%M%S)
DUMP=/opt/arpitvarta/backups/grahvarta-arpitvarta-$TS.sql.gz
NEW="docker compose -f docker-compose.nous.yml"

echo "==> Dumping the old database"
ssh "$SRC" 'docker exec arpitvarta-av-db-1 sh -c "pg_dump -U \$POSTGRES_USER -d \$POSTGRES_DB --no-owner --no-acl" | gzip' \
  | ssh "$DST" "cat > $DUMP && ls -lh $DUMP"

echo "==> Stopping the new backend"
ssh "$DST" "cd /opt/arpitvarta && $NEW stop backend"

echo "==> Copying uploads"
ssh "$SRC" 'docker run --rm -v arpitvarta_av_uploads:/u:ro alpine tar cz -C /u .' \
  | ssh "$DST" 'docker run --rm -i -v arpitvarta_uploads:/u alpine sh -c "rm -rf /u/* && tar xz -C /u && du -sh /u"'

echo "==> Restoring into the new database"
# Upload the remote part as a file: fed through stdin, `docker compose exec` would swallow the rest of it.
ssh "$DST" "cat > /tmp/arpitvarta-restore.sh" <<REMOTE
set -euo pipefail
cd /opt/arpitvarta
. ./.env
psql() { $NEW exec -T db psql -v ON_ERROR_STOP=1 -q -U "\$DB_USER" -d "\$DB_NAME" "\$@"; }
psql -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;" </dev/null 2>/dev/null
gunzip -c $DUMP | psql >/dev/null
psql <<'SQL'
DO \$\$
DECLARE c record; n bigint; total bigint := 0;
BEGIN
  FOR c IN SELECT table_name, column_name, data_type FROM information_schema.columns
           WHERE table_schema = 'public' AND data_type IN ('text', 'character varying', 'json', 'jsonb')
             AND table_name NOT LIKE '\_%' LOOP
    EXECUTE format(
      'UPDATE public.%I SET %I = replace(%I::text, %L, %L)::%s WHERE %I::text LIKE %L',
      c.table_name, c.column_name, c.column_name, '$OLD_URL', '$NEW_URL',
      CASE c.data_type WHEN 'character varying' THEN 'varchar' ELSE c.data_type END,
      c.column_name, '%$OLD_URL%');
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE NOTICE 'rewrote % rows in %.%', n, c.table_name, c.column_name; total := total + n; END IF;
  END LOOP;
  RAISE NOTICE 'URL rewrite: % rows', total;
END \$\$;
SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM professionals) AS professionals,
       (SELECT COUNT(*) FROM consultations) AS consultations;
SQL
REMOTE
ssh "$DST" "bash /tmp/arpitvarta-restore.sh && rm /tmp/arpitvarta-restore.sh"

echo "==> Starting the new backend (applies any newer migrations)"
ssh "$DST" "cd /opt/arpitvarta && $NEW up -d backend && sleep 8 && $NEW logs --tail 15 backend"
