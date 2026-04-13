#!/usr/bin/env bash
# Run on SERVER as root. Fixes authorized_keys when two keys were glued on one line
# (e.g. "...commentssh-ed25519 AAAA..." → newline before the second key type).
set -euo pipefail

AUTH=/root/.ssh/authorized_keys
[[ -f "$AUTH" ]] || { echo "No file: $AUTH"; exit 1; }

cp -a "$AUTH" "${AUTH}.bak.$(date +%s)"
echo "Backup created. Repairing merged lines in $AUTH ..."

# Insert newline before key type when glued (e.g. "...3551ssh-ed25519 AAAA..." — no space before "ssh")
perl -i -0777 -pe '
  s/([^\n])(ssh-ed25519[[:space:]])/$1\n$2/g;
  s/([^\n])(ssh-rsa[[:space:]])/$1\n$2/g;
  s/([^\n])(ecdsa-sha2-nistp256[[:space:]])/$1\n$2/g;
  s/([^\n])(ecdsa-sha2-nistp384[[:space:]])/$1\n$2/g;
  s/([^\n])(ecdsa-sha2-nistp521[[:space:]])/$1\n$2/g;
' "$AUTH"

# Drop exact duplicate lines (e.g. same lyftrr key added twice)
awk 'NF && !seen[$0]++' "$AUTH" > "${AUTH}.dedupe" && mv "${AUTH}.dedupe" "$AUTH"
chmod 600 "$AUTH"

echo "Done. Verify (one clean line per key):"
ssh-keygen -lf "$AUTH"
echo ""
echo "If this looks wrong, restore: cp ${AUTH}.bak.* $AUTH  (pick the newest .bak)"
