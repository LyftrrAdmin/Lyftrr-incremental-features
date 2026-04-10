#!/usr/bin/env bash
# Run on YOUR LAPTOP. Creates an SSH key pair for GitHub Actions → server deploy (no passphrase).
set -euo pipefail

OUT_DIR="${1:-$HOME/.ssh}"
KEY_NAME="${2:-lyftrr_github_deploy}"
PRIV="${OUT_DIR}/${KEY_NAME}"
PUB="${PRIV}.pub"

mkdir -p "$OUT_DIR"
chmod 700 "$OUT_DIR" 2>/dev/null || true

if [[ -f "$PRIV" ]]; then
  echo "Key already exists: $PRIV"
  echo "Remove it first or choose another name: $0 [dir] [keyname]"
  exit 1
fi

ssh-keygen -t ed25519 -f "$PRIV" -N "" -C "lyftrr-github-actions"

echo ""
echo "=== 1) GitHub → Repo → Settings → Secrets → SSH_PRIVATE_KEY ==="
echo "Paste the ENTIRE contents of this file (including BEGIN/END lines):"
echo "    $PRIV"
echo ""
echo "--- file: $PRIV ---"
cat "$PRIV"
echo "--- end ---"
echo ""

echo "=== 2) On the SERVER — log in as root (Hostinger console is fine), then run ==="
echo "    (Upload add-root-authorized-key.sh from this repo, or paste its contents.)"
echo ""
echo "    bash add-root-authorized-key.sh '$(cat "$PUB")'"
echo ""

echo "=== 3) Test from this machine ==="
echo "    ssh -i $PRIV -o IdentitiesOnly=yes root@YOUR_SERVER_IP 'echo ok'"
echo ""
