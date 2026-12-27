# Central migration stream

`manifest.json` is the explicit ordered allowlist for Central-only migrations. It references
the existing root-level SQL files rather than duplicating them. Read-only inventory and
classification-preview scripts are not migrations. The consolidated
`20261125_central_platform_schema_upgrade.sql` is intentionally excluded because it overlaps
the granular Central migrations and requires separate reconciliation.

The runner will not execute this stream until a Central schema baseline has been fingerprinted
and explicitly adopted. Do not run the migration command against a live database until the
expected fingerprint has been independently reviewed and a restorable backup is verified.
