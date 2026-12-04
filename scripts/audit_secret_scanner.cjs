const fs = require('fs');
const path = require('path');

const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', '.vitest']);
const IGNORE_FILES = new Set(['package-lock.json', 'audit_secret_scanner.cjs']);

const patterns = [
  { name: 'Private Key', regex: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/ },
  { name: 'AWS Access Key', regex: /AKIA[0-9A-Z]{16}/ },
  { name: 'Generic Secret/Password', regex: /(?:password|secret|api_key|apikey|private_key|auth_token)\s*[:=]\s*['"][A-Za-z0-9_\-\.\$\@\#\!\%]{8,}['"]/i },
  { name: 'Supabase JWT Pattern', regex: /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+/ },
  { name: 'Postmark / UUID Token', regex: /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/i }
];

let findings = [];

function scan(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    if (IGNORE_DIRS.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      scan(full);
    } else if (e.isFile() && !IGNORE_FILES.has(e.name)) {
      const ext = path.extname(e.name).toLowerCase();
      if (['.png', '.jpg', '.jpeg', '.gif', '.ico', '.svg', '.lock'].includes(ext)) continue;
      try {
        const text = fs.readFileSync(full, 'utf8');
        const lines = text.split('\n');
        lines.forEach((l, idx) => {
          patterns.forEach(p => {
            if (p.regex.test(l)) {
              const lower = l.toLowerCase();
              if (lower.includes('placeholder') || lower.includes('example') || lower.includes('test') || lower.includes('dummy') || lower.includes('vitest') || lower.includes('mock')) return;
              findings.push({
                file: path.relative('c:/CRM/atomic-crm', full).replace(/\\/g, '/'),
                line: idx + 1,
                rule: p.name,
                snippet: l.trim().slice(0, 120)
              });
            }
          });
        });
      } catch (err) {}
    }
  }
}

scan('c:/CRM/atomic-crm');
console.log(`Scan complete. Total findings: ${findings.length}`);
findings.slice(0, 50).forEach(f => {
  // Redact potential secret values
  const redacted = f.snippet.replace(/(['"])[A-Za-z0-9_\-\.\$\@\#\!\%]{8,}(['"])/g, '$1[REDACTED]$2');
  console.log(`[${f.rule}] ${f.file}:${f.line} -> ${redacted}`);
});
