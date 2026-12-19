#!/usr/bin/env bash
# Run interactively from WSL. Never pass passwords on the command line.
set +x
set -euo pipefail
umask 077
fail() { printf '%s\n' "$1" >&2; exit 1; }
ca=${1-/mnt/d/DentalFlow-Backups/staging-ca.crt}
[[ $# -le 1 && -s $ca && -f $ca ]] || fail 'Supply a trusted TLS CA file.'
[[ -t 0 && $EUID != 0 ]] || fail 'Run interactively as a non-root user.'
mountpoint -q /mnt/d || fail 'D drive not mounted.'
destination=/mnt/d/DentalFlow-Backups/Database
mkdir -p -- "$destination"
[[ ! -L $destination && $(realpath -- "$destination") == "$destination" ]] || fail 'Unsafe destination.'
script=$(realpath -- "$(dirname -- "$0")/staging-snapshot.sh")
work=$(mktemp -d /tmp/dentalflow-snapshot.XXXXXXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
trap 'exit 1' HUP INT TERM
mkdir "$work/out"
read -rp 'Verified uppercase public fingerprint: ' fingerprint
[[ $fingerprint =~ ^[A-F0-9]{40}$ ]] || fail 'Invalid fingerprint.'
unset password
IFS= read -rs -p 'Staging database password: ' password
printf '\n'
[[ -n $password && $password != *$'\r'* ]] || fail 'Invalid password.'
password=${password//\\/\\\\}
password=${password//:/\\:}
printf 'aws-0-ap-northeast-2.pooler.supabase.com:5432:postgres:postgres.zlloccntplmjtmqpntiy:%s\n' "$password" > "$work/pass"
unset password
started=$(date -u +%Y-%m-%dT%H:%M:%SZ)
STAGING_SNAPSHOT_CONNECTION=session bash "$script" "$work/out" "$fingerprint" "$ca" "$work/pass" > "$work/receipt"
rm -f -- "$work/pass"
files=("$work/out/"*.dump.gpg)
[[ ${#files[@]} == 1 && -s ${files[0]} ]] || fail 'Missing candidate.'
archive=${files[0]}
read -r digest path < "$work/receipt"
[[ $path == "$archive" && $digest =~ ^[a-f0-9]{64}$ ]] || fail 'Unexpected receipt.'
GPG_TTY=$(tty)
export GPG_TTY
if ! gpg --no-options --batch --decrypt "$archive" 2>/dev/null |
  pg_restore --file=/dev/null 2>/dev/null; then
  fail 'Local decryption or archive read failed.'
fi
copy=$(mktemp -d "$destination/staging-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX")
cd "$copy"
name=${archive##*/}
cp -- "$archive" "$name.partial"
sync -f "$name.partial"
printf '%s  %s\n' "$digest" "$name.partial" | sha256sum -c --status - || fail 'Copy verification failed.'
mv -- "$name.partial" "$name"
printf '%s  %s\n' "$digest" "$name" > "$name.sha256"
sync -f .
printf 'UTC start %s\nSHA256 %s\nCandidate %s/%s\n' "$started" "$digest" "$copy" "$name"
echo 'Local archive read and copy integrity verified. Isolated restore still required.'
