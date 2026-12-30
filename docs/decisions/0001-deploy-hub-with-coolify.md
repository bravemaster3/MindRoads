# 0001: Deploy the hub with Coolify

Date: 2026-12-23. State: accepted, asked for by the owner. Built in Phase 5.

**Decision.** The hub is deployed by Coolify from `infra/compose.yaml`, with an image built from `apps/hub/Dockerfile`. The rules are in SPEC 10.1.

**What changed in the spec.** It planned Docker Compose with Caddy. Coolify runs its own proxy on ports 80 and 443, so a Caddy container in the same file would compete for them. Caddy moves to an optional second file for servers without Coolify.

**Checked in the Coolify documentation on this date (4.7.13 is the newest release)**

- Compose from a git repository is supported. The file in the repository stays the source of truth.
- `${NAME:?}` marks a required setting and stops the deploy when it is empty.
- `SERVICE_PASSWORD_64_X` and `SERVICE_REALBASE64_64_X` generate secrets. `X` must not contain an underscore.
- Services without a restart rule get `unless-stopped`, so a one time migration needs `restart: "no"`.
- Coolify needs 2 CPU cores and 2 GB of memory for itself. The spec's 4 GB server is too tight for Coolify and the hub together: plan 8 GB, or run Coolify elsewhere.

**Not tested.** There is no hub yet, and Docker is not installed on the development computer. No Dockerfile exists yet, because a file for a missing app would be a stub.
