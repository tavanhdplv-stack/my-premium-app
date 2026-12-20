---
name: gitleaks-secret-scan
description: Scan workspace/git for leaked secrets and API keys using Gitleaks (--redact). Trigger: secret scan, gitleaks, pre-push credential audit.
---

# Gitleaks Secret Scan

## Mandatory Safety Rules
1. Always pass `--redact` so raw secret values never appear in logs or chat.
2. Never print or copy `.env*` contents; verify `.env*` is in `.gitignore` and untracked (`git ls-files .env*`).
3. Never commit scan reports; write any temporary report outside the repo (scratch dir).

## Commands (PowerShell)
```powershell
# Locate binary if not in PATH
$gl = (Get-Command gitleaks -ErrorAction SilentlyContinue)?.Source
if (-not $gl) { $gl = (Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\Gitleaks*" -Recurse -Filter "gitleaks.exe" | Select-Object -First 1 -ExpandProperty FullName) }

& $gl dir . --redact --no-banner --verbose            # working tree
& $gl git . --redact --no-banner --verbose            # git history
& $gl git --staged . --redact --no-banner --verbose   # staged changes
```

## Stack Checks (Next.js + Supabase + Firebase + R2)
- Never put Supabase `service_role`, OpenAI `sk-...`, R2 secrets, or FB Page tokens in `NEXT_PUBLIC_*`, `app/`, or git.
- Check static outputs (`out/`, `out-admin/`, `out-storefront/`) for accidentally bundled server secrets.
- Verify `.env*` files are ignored in `.gitignore` and absent from `git ls-files`.

## Output Format
Report only: file/line (or commit), rule ID (never raw value), true vs. false positive, and fix (move to `.env.local`, rotate, or `.gitleaksignore` only for confirmed false positives).
