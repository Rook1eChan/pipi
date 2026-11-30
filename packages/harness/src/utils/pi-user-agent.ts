export function getPipiUserAgent(version: string): string {
	const runtime = process.versions.bun ? `bun/${process.versions.bun}` : `node/${process.version}`;
	return `pipi/${version} (${process.platform}; ${runtime}; ${process.arch})`;
}
