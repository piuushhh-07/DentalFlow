#!/usr/bin/env bash
# Only for a fresh isolated PostgreSQL 17 target with its default public
# schema. Preserve owners, ACL entries, policies and every other command.
set -euo pipefail
LC_ALL=C awk '
  /^[0-9]+; [0-9]+ [0-9]+ SCHEMA - public / {
    if ($0 !~ /^[0-9]+; 2615 2200 SCHEMA - public pg_database_owner$/) exit 1
    count++
    next
  }
  {print}
  END {if (count != 1) exit 1}
'
