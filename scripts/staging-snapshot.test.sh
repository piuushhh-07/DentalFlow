#!/usr/bin/env bash
set -euo pipefail
umask 077
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
export GNUPGHOME="$root/keys"
mkdir "$GNUPGHOME" "$root/out" "$root/bin"
gpg --batch --pinentry-mode loopback --passphrase '' --quick-generate-key 'Synthetic Backup' rsa2048 encr 1d 2>/dev/null
fingerprint=$(gpg --batch --with-colons --list-keys 2>/dev/null | awk -F: '$1=="fpr" {print $10;exit}')
printf 'synthetic' > "$root/ca"
printf 'synthetic' > "$root/pass"
cat > "$root/bin/check" <<'STUB'
[[ $PGSSLMODE == verify-full && -s $PGSSLROOTCERT && -s $PGPASSFILE ]]
[[ $PGPORT == 5432 && $PGDATABASE == postgres && -z ${PGHOSTADDR-} && -z ${PGSERVICE-} && -z ${PGPASSWORD-} ]]
if [[ -e $(dirname "$0")/session ]]; then
  [[ $PGHOST == aws-0-ap-northeast-2.pooler.supabase.com && $PGUSER == postgres.zlloccntplmjtmqpntiy && ! -v PGOPTIONS ]]
else
  [[ $PGHOST == db.zlloccntplmjtmqpntiy.supabase.co && $PGUSER == postgres && $PGOPTIONS == -cdefault_transaction_read_only=on ]]
fi
STUB
cat > "$root/bin/psql" <<'STUB'
#!/usr/bin/env bash
set -eu
source "$(dirname "$0")/check"
[[ "$*" == *'begin read only;'*"current_setting('transaction_read_only') = 'on'"*'storage.objects'*'commit;'* ]]
cat "$(dirname "$0")/status"
STUB
cat > "$root/bin/pg_dump" <<'STUB'
#!/usr/bin/env bash
set -eu
source "$(dirname "$0")/check"
printf 'synthetic dump'
case $(cat "$(dirname "$0")/mode") in
  partial) exit 1 ;;
  changed) echo f > "$(dirname "$0")/status" ;;
esac
STUB
chmod 700 "$root/bin/"{psql,pg_dump}
unset STAGING_SNAPSHOT_CONNECTION
export PGOPTIONS=unexpected PGPORT=6543 PGUSER=unexpected PGHOST=unexpected
export PATH="$root/bin:$PATH" PGHOSTADDR=127.0.0.1 PGSERVICE=unexpected PGPASSWORD=synthetic
run_snapshot() {
  bash scripts/staging-snapshot.sh "$root/out" "$1" "$root/ca" "$root/pass"
}
reject_snapshot() {
  if run_snapshot "$1" >/dev/null 2>&1; then exit 1; fi
  [[ -z $(ls -A "$root/out") ]]
}
echo t > "$root/bin/status"
echo success > "$root/bin/mode"
reject_snapshot 0000000000000000000000000000000000000000
chmod 644 "$root/pass"
reject_snapshot "$fingerprint"
chmod 600 "$root/pass"
for mode in partial changed; do
  echo "$mode" > "$root/bin/mode"
  reject_snapshot "$fingerprint"
done
echo success > "$root/bin/mode"
reject_snapshot "$fingerprint"
echo t > "$root/bin/status"
run_snapshot "$fingerprint" >/dev/null
files=("$root/out/"*.dump.gpg)
[[ ${#files[@]} == 1 && $(stat -c %a "${files[0]}") == 600 ]]
[[ $(gpg --batch --decrypt "${files[0]}" 2>/dev/null) == 'synthetic dump' ]]
mv "${files[0]}" "$root/direct.gpg"
STAGING_SNAPSHOT_CONNECTION=transaction reject_snapshot "$fingerprint"
touch "$root/bin/session"
export STAGING_SNAPSHOT_CONNECTION=session
echo partial > "$root/bin/mode"
reject_snapshot "$fingerprint"
echo success > "$root/bin/mode"
run_snapshot "$fingerprint" >/dev/null
files=("$root/out/"*.dump.gpg)
[[ ${#files[@]} == 1 && $(gpg --batch --decrypt "${files[0]}" 2>/dev/null) == 'synthetic dump' ]]
echo 'Staging snapshot safeguards passed.'

schema='4; 2615 2200 SCHEMA - public pg_database_owner'
acl='5; 0 0 ACL - SCHEMA public pg_database_owner'
filter=scripts/staging-snapshot-restore-list.sh
[[ $(printf '%s\n' "$schema" "$acl" | bash "$filter") == "$acl" ]]
for invalid in "$acl" "$schema"$'\n'"$schema" "${schema% *} other_role"; do
  if bash "$filter" <<< "$invalid" >/dev/null; then exit 1; fi
done

# Exercise the interactive wrapper with a disposable drive and synthetic input.
mkdir "$root/drive" "$root/scripts"
cp scripts/staging-snapshot.sh "$root/scripts/"
sed -e 's|/mnt/d/|../drive/|g' -e '/^mountpoint /d' -e '/^\[\[ -t 0/d' -e 's/^GPG_TTY=.*/GPG_TTY=/' \
  scripts/staging-snapshot-wsl.sh > "$root/scripts/staging-snapshot-wsl.sh"
sed -i "s|../drive/|$root/drive/|g" "$root/scripts/staging-snapshot-wsl.sh"
mkdir "$root/drive/DentalFlow-Backups"
cp "$root/ca" "$root/drive/DentalFlow-Backups/staging-ca.crt"
cat > "$root/bin/pg_restore" <<'STUB'
#!/usr/bin/env bash
set -eu
[[ "$*" == --file=/dev/null && $(cat) == 'synthetic dump' ]]
[[ ! -f $(dirname "$0")/reject ]]
STUB
chmod 700 "$root/bin/pg_restore"
cat >> "$root/bin/check" <<'STUB'
[[ $(cat "$PGPASSFILE") == 'aws-0-ap-northeast-2.pooler.supabase.com:5432:postgres:postgres.zlloccntplmjtmqpntiy:fake\:secret\\test' ]]
STUB
run_wrapper() {
  printf '%s\n' "$fingerprint" 'fake:secret\test' | bash "$root/scripts/staging-snapshot-wsl.sh"
}
touch "$root/bin/reject"
if run_wrapper >/dev/null 2>&1; then exit 1; fi
drive="$root/drive/DentalFlow-Backups/Database"
[[ -z $(ls -A "$drive") ]]
rm "$root/bin/reject"
receipt=$(run_wrapper)
[[ $receipt == *'UTC start '*Z*'SHA256 '* && $receipt != *secret* ]]
copies=("$drive"/staging-*)
[[ ${#copies[@]} == 1 ]]
(cd "${copies[0]}" && sha256sum --check --status ./*.sha256)
echo 'WSL synthetic copy and failure checks passed.'
