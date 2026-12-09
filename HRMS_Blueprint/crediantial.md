# Credential inventory — intentionally redacted

This file is part of a public repository. **Never store usernames, email addresses, passwords, API keys, recovery codes, database URLs, or other secrets here.**

| Service | Account identifier | Credential |
|---|---|---|
| Cloudflare | REDACTED | ROTATE / STORE IN PASSWORD MANAGER |
| GoDaddy | REDACTED | ROTATE / STORE IN PASSWORD MANAGER |
| Supabase (account 1) | REDACTED | ROTATE / STORE IN PASSWORD MANAGER |
| Supabase (account 2) | REDACTED | ROTATE / STORE IN PASSWORD MANAGER |
| GitHub (account 1) | REDACTED | ROTATE / STORE IN PASSWORD MANAGER |
| GitHub (account 2) | REDACTED | ROTATE / STORE IN PASSWORD MANAGER |
| GitHub (account 3) | REDACTED | ROTATE / STORE IN PASSWORD MANAGER |
| GitHub (account 4) | REDACTED | ROTATE / STORE IN PASSWORD MANAGER |

## Required incident response

The previous version of this file contained credential-like values and account identifiers in a public repository. Removing them from the current branch does **not** remove them from Git history, forks, caches, or clones.

1. Immediately change every password that was present in the previous version. Revoke active sessions and review account sign-in/activity logs.
2. Rotate any API keys, access tokens, app passwords, recovery codes, or service credentials that may have been exposed elsewhere in repository history.
3. Enable MFA on every affected service.
4. Store replacement credentials only in a password manager and deployment secret store. Never commit them to Git.
5. If repository history must be scrubbed, coordinate a controlled history rewrite after rotating credentials; history rewriting alone is not a substitute for rotation.

This document deliberately contains no live identifiers or secrets.
