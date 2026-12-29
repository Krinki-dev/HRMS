# Tenant storage resolver — current implementation note

**Last source review:** 2026-12-14  
**Audited source SHA:** `0f2c639b56d8ccfbb106b0000ba0308b64617bdc`

## Current routing behavior

The storage resolver is implemented and wired into `backend/shared/middleware/tenant.js`; it is not a standalone helper awaiting middleware integration.

- Central tenant identity (`tenants.id`) is distinct from operational company identity (`companies.id`).
- For known tenant hosts, middleware reads the Central tenant record, rejects suspended tenants except the narrow billing-recovery routes, and calls `resolveTenantDB(tenant)`.
- `resolveTenantDB` calls the pure `resolveTenantStorageTarget` helper and creates/reuses a Prisma client for the returned PostgreSQL URL.
- Production middleware does not fall back to a generic tenant database when a tenant is unclassified, pending, failed or otherwise unavailable. Resolver/connection errors return 503.
- In development only, root/preview hosts without a known tenant may use `DEV_TENANT_DATABASE_URL` and optional `DEV_TENANT_SCHEMA`. Known development tenant subdomains still resolve through the Central storage record and the storage resolver. This fallback is not production routing.

## Storage policy enforced by source

- Free/Trial managed-cloud tenants: shared operational `public` schema.
- Paid managed-cloud tenants: dedicated schema derived from the immutable Central tenant UUID.
- Customer-managed `local` / `external_cloud` PostgreSQL: dedicated database, no schema override; registration remains disabled unless `CUSTOMER_DATABASE_CONNECTIONS_ENABLED=true` is explicitly set after outbound network policy approval.
- Legacy/unclassified storage is rejected. Only `ready` storage is routable.
- Schema name and tier must agree exactly; dedicated schema must equal the tenant UUID-derived schema. The resolver is side-effect free: it does not create schemas, copy rows or mutate Central metadata.

## Signup and provisioning boundary

The current signup path in `backend/modules/platform/platform.service.js`:
1. Validates registration inputs and customer-managed connection feature gate.
2. Builds the storage descriptor and preflights the selected PostgreSQL database and required HRMS tables.
3. Creates the Central tenant row with a 30-minute provisioning lease and inactive Central user index.
4. Seeds the existing operational company, role and admin user in one tenant DB transaction.
5. Activates the tenant and Central user index only if the original lease token is still current and unexpired.

This is not a full database provisioning/migration workflow. It assumes the selected operational database/schema already contains the required HRMS tables.

## Paid promotion is inventory-only

Platform Admin `GET /tenants/:id/migration-preview` inventories a managed-cloud shared-schema tenant and records `inventory_only` or `blocked` status in the append-only migration audit table. It does **not** create a dedicated schema, copy tenant data, reconcile foreign keys, change storage metadata or activate a paid plan. No automatic paid shared-to-dedicated copy/cutover/rollback implementation was found in the audited active source.

Do not mark paid storage ready in a dedicated schema until a reviewed migration workflow has copied and reconciled every tenant-owned row and relation, verified destination counts/ownership, and proved rollback.

## Backup and deletion safety

- Tenant-specific backup target selection permits ready dedicated schema/database targets only; shared and legacy tenant backups remain blocked.
- Backup artifact generation currently gzip-compresses PostgreSQL dumps; application-layer artifact encryption and a verified restore implementation/drill are not established.
- Permanent tenant deletion remains fail-closed until independently verified restore, ownership and approval gates pass.
- Standard server startup does not activate the backup scheduler; scheduler fixes and deployment configuration remain separate work.

## Validation status

This note reflects static source review only. No live Central/tenant database catalog, provisioning, paid migration, backup, restore or deployment operation was performed. See `cycles/CYCLE-01-SOURCE-AUDIT-PHASE-142.md` and HRMS-CORR-002 for current release blockers.


## Customer-managed database destination allowlist (2026-12-26)

- Customer-managed connection modes remain disabled unless CUSTOMER_DATABASE_CONNECTIONS_ENABLED is exactly true.
- external_cloud and explicitly configured cloud database URLs additionally require the exact hostname to appear in CUSTOMER_DATABASE_ALLOWED_HOSTS (comma-separated, no wildcards).
- The resolver rejects cloud metadata/link-local destinations and rejects private/reserved literal IP targets for external-cloud endpoints. Local customer-managed mode may use private LAN/loopback targets because it is intended for a customer-controlled server.
- This is defense in depth, not a substitute for DNS-rebinding protection or a verified outbound firewall. The flag must remain false until the deployment egress policy blocks loopback, link-local, metadata and unauthorized private infrastructure; a hostname allowlist does not pin DNS answers.


### IPv6 literal hardening (2026-12-26)

External-cloud/configured-cloud database targets are also checked as IPv6 literals. IPv4-mapped/compatible IPv6 inherits IPv4 restrictions; non-global-unicast, unique-local, link-local, multicast, loopback, unspecified, documentation, benchmarking, discard-only and ORCHID special-purpose ranges are rejected. The AWS IPv6 metadata endpoint `fd00:ec2::254` is blocked for both local and cloud targets. This remains defense-in-depth: hostname allowlisting does not pin DNS answers or prevent DNS rebinding, so verified deployment egress controls remain mandatory before enabling customer-managed connections.

### Customer-cloud PostgreSQL TLS enforcement (2026-12-29)

- The storage resolver forces `sslmode=verify-full` for `external_cloud` and explicitly configured cloud PostgreSQL URLs. This requires encrypted transport plus trusted certificate and hostname verification; weaker or missing `sslmode` values cannot downgrade the connection.
- Explicit Prisma `sslaccept` values other than `strict` are rejected with `CUSTOMER_DATABASE_TLS_INSECURE`, preventing invalid-certificate or invalid-hostname acceptance overrides. Customer-local mode is not forced to public-cloud TLS because its approved transport boundary is customer-controlled private connectivity/VPN.
- The customer-managed connection feature gate remains disabled by default. Source-level hostname/IP checks and TLS do not prevent DNS rebinding or prove deployment egress firewall/VPN enforcement. Do not enable `CUSTOMER_DATABASE_CONNECTIONS_ENABLED` until deployment network controls are independently installed and evidenced.
- No external/customer database connection, DNS lookup, network test, deployment change or production configuration change was performed.


### Duplicate TLS query-parameter hardening (2026-12-29)

- The resolver inspects every sslaccept query-parameter occurrence, not only the first. Any non-empty value other than strict is rejected, so a duplicate insecure override cannot be hidden behind an earlier strict value (or vice versa).
- Added regression cases for both duplicate-parameter orders. These tests were added but not run, as instructed.
