#!/usr/bin/env bash
# Run on the SERVER as root (or sudo). Adds your public key so GitHub Actions can SSH as root.
# Usage:
#   bash add-root-authorized-key.sh 'ssh-ed25519 AAAA... comment'
#
# Get the quoted line from scripts/generate-github-deploy-key.sh output or from: ssh-keygen -y -f private_key
set -euo pipefail

PUB="${1:?Usage: $0 'ssh-ed25519 AAAA... comment'}"
PUB="${PUB//$'\r'/}"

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

# Fix older broken files where two keys were glued on one line; remove duplicate lines
if [[ -s "$AUTH" ]]; then
  perl -i -0777 -pe '
    s/([^\n])(ssh-ed25519[[:space:]])/$1\n$2/g;
    s/([^\n])(ssh-rsa[[:space:]])/$1\n$2/g;
    s/([^\n])(ecdsa-sha2-nistp256[[:space:]])/$1\n$2/g;
    s/([^\n])(ecdsa-sha2-nistp384[[:space:]])/$1\n$2/g;
    s/([^\n])(ecdsa-sha2-nistp521[[:space:]])/$1\n$2/g;
  ' "$AUTH" 2>/dev/null || true
  awk 'NF && !seen[$0]++' "$AUTH" > "${AUTH}.tmp" && mv "${AUTH}.tmp" "$AUTH"
  chmod 600 "$AUTH"
fi

if grep -qxF "$PUB" "$AUTH" 2>/dev/null; then
  echo "This key is already in $AUTH"
else
  # If the file exists but has no trailing newline, the next append would glue two keys on one line.
  if [[ -s "$AUTH" ]]; then
    last="$(tail -c1 "$AUTH" 2>/dev/null || true)"
    if [[ -n "$last" && "$last" != $'\n' ]]; then
      printf '\n' >> "$AUTH"
      echo "(Fixed missing newline at end of $AUTH)"
    fi
  fi
  printf '%s\n' "$PUB" >> "$AUTH"
  echo "Added key to $AUTH"
fi

echo "Fingerprints in authorized_keys (expect one line per key; if lines look merged, edit the file):"
ssh-keygen -lf "$AUTH" 2>/dev/null || echo "Could not parse $AUTH — ensure one ssh-ed25519 (or rsa) key per line."

echo ""
echo "Optional: ensure root can login with a key (check then reload sshd):"
echo "  grep -E '^PermitRootLogin|^#PermitRootLogin' /etc/ssh/sshd_config"
echo "  # Should be 'yes', 'prohibit-password', or 'without-password' — not 'no'"
echo "  # Then: systemctl reload sshd  (or service ssh reload)"
