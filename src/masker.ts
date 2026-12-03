/**
 * Masks passwords, tokens and API keys before storing or sending to LLM.
 */

const MASK = "[REDACTED]";

// Patterns: key=value, JSON fields, Bearer tokens, common env var names
const PATTERNS: RegExp[] = [
  // key=value style: password=abc123, token=xyz, api_key=...
  /(?<=(password|passwd|pwd|token|api[_-]?key|secret|authorization|auth|credential|access[_-]?key|private[_-]?key)\s*[=:]\s*)\S+/gi,
  // JSON field style: "password": "value" or "token":"value"
  /(?<=(["'])(password|passwd|pwd|token|api[_-]?key|secret|authorization|auth|credential|access[_-]?key|private[_-]?key)\2\s*:\s*["'])[^"']+(?=["'])/gi,
  // Bearer / Basic tokens in headers
  /(?<=(Bearer|Basic)\s+)[A-Za-z0-9\-._~+/]+=*/g,
  // AWS-style access keys (AKIA...)
  /\b(AKIA|ASIA|AROA)[A-Z0-9]{16}\b/g,
  // Generic long hex/base64 secrets (32+ chars with no spaces, looks like a token)
  /\b[A-Za-z0-9+/]{32,}={0,2}\b/g,
];

export function maskSecrets(text: string): string {
  let masked = text;
  for (const pattern of PATTERNS) {
    masked = masked.replace(pattern, MASK);
  }
  return masked;
}
