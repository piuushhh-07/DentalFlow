# Encrypted staging snapshot from WSL

Use this only on the trusted owner workstation with a separate encrypted recovery key copy. Freeze staging writes, including Auth, Storage, jobs and billing delivery, before capture. Confirm the private bucket is empty. Use PostgreSQL 17 clients, GNU coreutils, Bash and GnuPG with a working pinentry. Restrict Windows access to the backup directory and exclude it from sync.

1. Confirm the staging **session** endpoint in Supabase matches `aws-0-ap-northeast-2.pooler.supabase.com`, port `5432`, database `postgres`, user `postgres.zlloccntplmjtmqpntiy`. Stop on any difference.
2. Place a trusted CA bundle for the pooler certificate at `/mnt/d/DentalFlow-Backups/staging-ca.crt` or supply its path as the sole argument. The direct database CA may differ. Keep TLS hostname verification enabled.
3. From the checkout root, run the following as a non-root WSL user.

```bash
bash scripts/staging-snapshot-wsl.sh
```

Enter the independently verified 40-character uppercase public fingerprint and the staging database password at the hidden password prompt. Unlock the local recovery key via GnuPG pinentry. Keep credentials and key identifiers private.

The wrapper selects `STAGING_SNAPSHOT_CONNECTION=session` for this invocation only. The underlying script defaults to direct connections. Both paths clear inherited libpq settings and require verified TLS. Session mode omits unsupported startup options, probes in explicit read-only transactions and uses PostgreSQL 17 pg_dump's read-only transaction. There is no transaction-pool fallback.

The wrapper decrypts the encrypted candidate into `pg_restore --file=/dev/null`, checks the copied ciphertext against its original SHA-256 and writes a timestamped folder under `/mnt/d/DentalFlow-Backups/Database`. Record the printed UTC start and SHA-256 independently. Discard any partial or failed copy from consideration. Never upload the backup or password file.

A successful read does not prove recovery. Follow [the isolated restore and verification steps](STAGING_DATABASE_MIGRATIONS.md#encrypted-staging-snapshot-on-an-owner-controlled-linux-machine) before seeking migration approval. This capture excludes object bytes and global roles.
