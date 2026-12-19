#!/usr/bin/env bash
# Run on a trusted operator machine only. Never supply a password on the CLI.
set -euo pipefail
umask 077
fail() { printf '%s\n' "$1" >&2; exit 1; }
[[ $# == 4 ]] || fail 'Expected private directory, public fingerprint, CA file and password file.'
[[ -d $1 && ! -L $1 && $(stat -c '%u:%a' "$1") == "$(id -u):700" ]] || fail 'Require an owner-only backup directory.'
destination=$(realpath -- "$1")
repo=$(realpath -- "$(dirname -- "$0")/..")
[[ "$destination/" != "$repo/"* ]] || fail 'Refusing backup inside checkout.'
[[ $2 =~ ^[A-F0-9]{40}$ ]] || fail 'Expected a complete uppercase OpenPGP fingerprint.'
[[ -s $3 && -f $3 && -s $4 && -f $4 && ! -L $4 && $(stat -c '%u:%a' "$4") == "$(id -u):600" ]] || fail 'Require CA and owner-only password file.'
# Clear inherited libpq options, including PGHOSTADDR, PGSERVICE and PGOPTIONS.
case ${STAGING_SNAPSHOT_CONNECTION-direct} in
  direct)
    host=db.zlloccntplmjtmqpntiy.supabase.co
    role=postgres
    options=(PGOPTIONS=-cdefault_transaction_read_only=on)
    ;;
  session)
    host=aws-0-ap-northeast-2.pooler.supabase.com
    role=postgres.zlloccntplmjtmqpntiy
    # Supavisor may reject startup options. Use explicit read-only transactions
    # for the probes. PostgreSQL 17 pg_dump starts its own READ ONLY transaction.
    options=()
    ;;
  *) fail 'Expected direct or session staging connection.' ;;
esac
pg=(env -i PATH="$PATH" LC_ALL=C PGHOST="$host"
    PGPORT=5432 PGDATABASE=postgres PGUSER="$role" PGSSLMODE=verify-full
    PGSSLROOTCERT="$(realpath -- "$3")" PGPASSFILE="$(realpath -- "$4")"
    PGCONNECT_TIMEOUT=10 "${options[@]}")
gpg_options=(--no-options --batch --no-tty --no-auto-key-locate --trust-model always --recipient "$2" --encrypt)
# Check that the locally pinned recipient actually supports encryption.
gpg "${gpg_options[@]}" </dev/null >/dev/null 2>/dev/null || fail 'Encryption recipient unavailable.'
check_storage() {
  local status
  status=$("${pg[@]}" psql -XqAtw -v ON_ERROR_STOP=1 -c "
    begin read only;
    select current_user = 'postgres' and current_database() = 'postgres'
      and current_setting('server_version_num')::int / 10000 = 17
      and current_setting('transaction_read_only') = 'on'
      and not exists (select from storage.objects)
      and (select count(*) from storage.buckets) = 1
      and exists (select from storage.buckets where id='dentalflow-insurance-private' and public is false)
      and to_regclass('public._prisma_migrations') is not null;
    commit;" 2>/dev/null) || fail 'Staging precondition query failed.'
  [[ $status == t ]] || fail 'Unexpected staging state or private files require a coordinated object backup.'
}
check_storage
partial=$(mktemp -- "$destination/.snapshot.XXXXXXXXXXXX")
trap 'rm -f -- "$partial"' EXIT
# pipefail prevents publishing a successfully encrypted partial dump.
if ! "${pg[@]}" pg_dump -w -Fc --lock-wait-timeout=15s --schema=public --schema=private --schema=auth --schema=storage 2>/dev/null |
  gpg "${gpg_options[@]}" >"$partial" 2>/dev/null; then
  fail 'Snapshot failed. No recovery point created.'
fi
check_storage
target="$destination/staging-$(date -u +%Y%m%dT%H%M%SZ)-${partial##*.}.dump.gpg"
sync -f "$partial"
ln -- "$partial" "$target"
sync -f "$destination"
sha256sum -- "$target"
echo 'Encrypted candidate only. Verify owner decryption and isolated restore before migration.'
