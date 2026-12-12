/**
 * Looks for things that must not go into a published repo without a decision.
 * Errs toward holding: a false hit costs one tap, a miss cannot be withdrawn.
 * Returns the kinds found, never the matched text.
 */

const RULES: [string, RegExp][] = [
	['private key', /-----BEGIN [A-Z ]*PRIVATE KEY/],
	['AWS key', /\bAKIA[0-9A-Z]{16}\b/],
	['GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
	['API key', /\b(sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|hf_[A-Za-z0-9]{30,})/],
	['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
	['Tailscale key', /\btskey-[a-z]+-[A-Za-z0-9-]{10,}/],
	['signed token', /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
	['Discord token', /\b[MNO][A-Za-z0-9_-]{23,25}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,}/],
	['password in a web address', /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"<>]+:[^\s/@'"<>${}]{3,}@[^\s/'"<>]+/i],
	['password or key setting', /(pass(word|wd)?|secret|token|api[_-]?key|private[_-]?key)["']?\s*[:=]\s*["']?(?![<${*[]|your|xxx|changeme|example|process\.|os\.|env\.|null|none|true|false|undefined)(?=[^\s"',;()]*\d)[^\s"',;()]{8,}/i],
	['password written out', /\b(password|passphrase|passcode)\s+(is|:)\s+(?=\S*\d)\S{6,}/i],
	['card number', /\b(4\d{3}|5[1-5]\d{2}|3[47]\d{2})([ -]\d{4}){3}\b/],
	['US social security number', /\b\d{3}-\d{2}-\d{4}\b/]
];

export function scanForSecrets(text: string): string[] {
	return RULES.filter(([, re]) => re.test(text)).map(([name]) => name);
}
