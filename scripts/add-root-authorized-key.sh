#!/usr/bin/env bash
# Run on the SERVER as root (or sudo). Adds your public key so GitHub Actions can SSH as root.
# Usage:
#   bash add-root-authorized-key.sh 'ssh-ed25519 AAAA... comment'
#
# Get the quoted line from scripts/generate-github-deploy-key.sh output or from: ssh-keygen -y -f private_key
set -euo pipefail

PUB="${1:?Usage: $0 'ssh-ed25519 AAAA... comment'}"

if [[ "$PUB" == ssh-rsa\ * ]] || [[ "$PUB" == ssh-ed25519\ * ]] || [[ "$PUB" == ecdsa-* ]]; then
  :
else
  echo "Error: argument should be a single line starting with ssh-rsa, ssh-ed25519, or ecdsa-*"
  exit 1
fi

install -d -m 700 /root/.ssh
AUTH=/root/.ssh/authorized_keys
touch "$AUTH"
chmod 600 "$AUTH"

if grep -qxF "$PUB" "$AUTH" 2>/dev/null; then
  echo "This key is already in $AUTH"
else
  echo "$PUB" >> "$AUTH"
  echo "Added key to $AUTH"
fi

echo "Fingerprints in authorized_keys:"
ssh-keygen -lf "$AUTH"

echo ""
echo "Optional: ensure root can login with a key (check then reload sshd):"
echo "  grep -E '^PermitRootLogin|^#PermitRootLogin' /etc/ssh/sshd_config"
echo "  # Should be 'yes', 'prohibit-password', or 'without-password' — not 'no'"
echo "  # Then: systemctl reload sshd  (or service ssh reload)"
