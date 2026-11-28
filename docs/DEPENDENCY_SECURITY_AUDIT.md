# Dependency security audit runbook

## Current finding

A GitHub Actions dependency installation on 2026-11-28 reported **16 npm vulnerabilities** in the lockfile dependency tree: 7 moderate, 8 high, and 1 critical. That installation summary does not identify the affected packages or distinguish runtime dependencies from development-only dependencies.

No automatic dependency upgrades or `npm audit fix` operations have been performed.

## Automated report

The **Dependency Security Audit** workflow runs weekly, after changes to `package.json` or `package-lock.json` on `master`, and can also be triggered manually. It produces two reports:

- All locked dependencies.
- Production dependencies only (`npm audit --omit=dev`).

The workflow publishes severity counts and package-level direct/transitive, affected-range, and fix-availability information in the GitHub Actions summary. It uploads the raw npm audit JSON as a 30-day artifact.

## Triage procedure

1. Review the production-only report first; identify critical/high issues reachable in production.
2. For each advisory, identify the direct dependency that introduces the vulnerable transitive package and the supported patched version.
3. Check release notes and compatibility for Next.js, Prisma, Supabase, Playwright, and other core dependencies before upgrading.
4. Prefer targeted, non-breaking upgrades. Do not run `npm audit fix --force` as a blanket remediation.
5. Update the lockfile on a dedicated branch, run the full GitHub Actions CI, and review the dependency diff.
6. Record any accepted risk with affected versions, exposure, compensating controls, and a review date.

A clean report is not a substitute for application security review, tenant-isolation verification, or runtime monitoring.
