export const credentialRules = [
  ['private-key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ['github-token', /(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/],
  ['aws-access-key', /(?:AKIA|ASIA)[A-Z0-9]{16}/],
  ['stripe-live-key', /[sr]k_live_[A-Za-z0-9]{16,}/],
  ['npm-token', /npm_[A-Za-z0-9]{30,}/],
];
