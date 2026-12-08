export function sensitiveFile(name) {
  const parts = name.replaceAll('\\', '/').toLowerCase().split('/');
  const base = parts.at(-1);
  return parts.some(part => ['.runtime', '.tools', 'reports', '.secrets', 'secrets', 'credentials', '.aws', '.ssh'].includes(part)) ||
    (base === '.env' || base.startsWith('.env.')) && base !== '.env.example' ||
    /\.(?:key|pem|p12|pfx|jks|keystore)$/.test(base) ||
    /^(?:id_rsa|id_dsa|id_ecdsa|id_ed25519)(?:\.pub)?$/.test(base) && !base.endsWith('.pub') ||
    ['.npmrc', '.netrc', '_netrc', '.git-credentials', 'credentials.json', 'service-account.json', 'serviceaccount.json'].includes(base) ||
    base.endsWith('.local.json') || base.endsWith('.tfstate') || base.endsWith('.tfstate.backup');
}
