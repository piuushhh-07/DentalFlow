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
cat > "$root/bin/psql" <<'STUB'
#!/usr/bin/env bash
set -eu
[[ $PGHOST == db.zlloccntplmjtmqpntiy.supabase.co && $PGSSLMODE == verify-full && -z ${PGHOSTADDR-} && -z ${PGSERVICE-} && -z ${PGPASSWORD-} ]]
[[ "$*" == *'storage.objects'* ]] || exit 1
cat "$(dirname "$0")/status"
STUB
cat > "$root/bin/pg_dump" <<'STUB'
#!/usr/bin/env bash
set -eu
[[ $PGHOST == db.zlloccntplmjtmqpntiy.supabase.co && $PGSSLMODE == verify-full && -z ${PGHOSTADDR-} ]]
printf 'synthetic dump'
case $(cat "$(dirname "$0")/mode") in
  partial) exit 1 ;;
  changed) echo f > "$(dirname "$0")/status" ;;
esac
STUB
chmod 700 "$root/bin/"{psql,pg_dump}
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
echo 'Staging snapshot safeguards passed.'

schema='4; 2615 2200 SCHEMA - public pg_database_owner'
acl='5; 0 0 ACL - SCHEMA public pg_database_owner'
filter=scripts/staging-snapshot-restore-list.sh
[[ $(printf '%s\n' "$schema" "$acl" | bash "$filter") == "$acl" ]]
for invalid in "$acl" "$schema"$'\n'"$schema" "${schema% *} other_role"; do
  if bash "$filter" <<< "$invalid" >/dev/null; then exit 1; fi
done
