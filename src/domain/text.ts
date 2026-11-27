/**
 * Text layout without a font engine.
 *
 * The card is SVG and the renderer that finally draws it (browser, crawler,
 * chat client, or resvg with the shipped subset) owns the real font metrics.
 * We still need *some* notion of width to wrap lines, so every character gets
 * an approximate advance width expressed in `em`.
 */

const XML_ESCAPES: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&apos;',
};

export function escapeXml(value: string): string {
	return value.replace(/[&<>"']/g, (ch) => XML_ESCAPES[ch] ?? ch);
}

/** Collapses whitespace and drops control characters, keeping the text one line. */
export function plainText(value: string): string {
	return value
		.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

/** Advance width of one code point in em. Latin is narrow, CJK is full width. */
export function ratioOf(codePoint: number): number {
	if (codePoint === 0x20) return 0.28;
	if (codePoint < 0x7f) return 0.55;
	if (codePoint >= 0x1100 && codePoint <= 0x11ff) return 0.9;
	if (codePoint >= 0x2e80) return 1;
	if (codePoint >= 0x0400 && codePoint <= 0x04ff) return 0.6;
	return 0.62;
}

export function measureText(text: string, fontSize: number): number {
	let total = 0;
	for (const char of text) total += ratioOf(char.codePointAt(0) ?? 0x20);
	return total * fontSize;
}

interface Unit {
	text: string;
	width: number;
	space: boolean;
}

const CJK_BREAK = /[\u2e80-\u9fff\u3000-\u303f\uf900-\ufaff\uff00-\uffef]/;

/** Closing punctuation must not start a line, so it stays glued to its word. */
const CLOSING = /^[\u3001\u3002\uff0c\uff0e\uff1b\uff1a\uff01\uff1f\uff09\u3011\u300b\u300d\u300f\u201d\u2019\u2026]/;

const SEGMENTER =
	typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;

/**
 * Splits into wrap candidates. CJK goes by dictionary word when the runtime has
 * ICU segmentation, so a break never lands inside a word ("其余" stays whole);
 * latin goes by word; spaces ride along on the preceding unit and are trimmed at
 * the line end.
 */
function unitsOf(text: string, fontSize: number): Unit[] {
	const units: Unit[] = [];

	if (SEGMENTER !== null) {
		let pending = '';
		for (const { segment } of SEGMENTER.segment(text)) {
			if (segment.trim() === '') {
				const previous = units[units.length - 1];
				if (previous === undefined) {
					pending += ' ';
				} else {
					previous.text += ' ';
					previous.width = measureText(previous.text, fontSize);
				}
				continue;
			}
			const previous = units[units.length - 1];
			if (previous !== undefined && CLOSING.test(segment)) {
				previous.text += segment;
				previous.width = measureText(previous.text, fontSize);
				continue;
			}
			const chunk = pending + segment;
			pending = '';
			units.push({ text: chunk, width: measureText(chunk, fontSize), space: false });
		}
		return units;
	}

	for (const char of text) {
		const space = char === ' ';
		const width = measureText(char, fontSize);
		const previous = units[units.length - 1];
		const joinable =
			previous !== undefined &&
			!previous.space &&
			!space &&
			!CJK_BREAK.test(char) &&
			!CJK_BREAK.test(previous.text);
		if (joinable) {
			previous.text += char;
			previous.width += width;
			continue;
		}
		units.push({ text: char, width, space });
	}
	return units;
}

/** Cuts a single over-long word down to the width budget, no ellipsis. */
function hardSplit(text: string, fontSize: number, maxWidth: number): string[] {
	const lines: string[] = [];
	let current = '';
	let width = 0;
	for (const char of text) {
		const charWidth = measureText(char, fontSize);
		if (width + charWidth > maxWidth && current !== '') {
			lines.push(current);
			current = '';
			width = 0;
		}
		current += char;
		width += charWidth;
	}
	if (current !== '') lines.push(current);
	return lines;
}

export function truncateToWidth(text: string, fontSize: number, maxWidth: number): string {
	const ellipsis = '\u2026';
	const budget = maxWidth - measureText(ellipsis, fontSize);
	let current = '';
	let width = 0;
	for (const char of text) {
		const charWidth = measureText(char, fontSize);
		if (width + charWidth > budget) return `${current.trimEnd()}${ellipsis}`;
		current += char;
		width += charWidth;
	}
	return current;
}

function wrapOnce(text: string, fontSize: number, maxWidth: number, maxLines: number): string[] {
	const source = plainText(text);
	if (source === '') return [];

	const lines: string[] = [];
	let current = '';
	let currentWidth = 0;

	const pushCurrent = (): void => {
		lines.push(current.trimEnd());
		current = '';
		currentWidth = 0;
	};

	for (const unit of unitsOf(source, fontSize)) {
		if (unit.space && current === '') continue;
		if (currentWidth + unit.width <= maxWidth) {
			current += unit.text;
			currentWidth += unit.width;
			continue;
		}
		if (unit.width > maxWidth) {
			if (current !== '') pushCurrent();
			const parts = hardSplit(unit.text, fontSize, maxWidth);
			for (const part of parts.slice(0, -1)) lines.push(part);
			current = parts[parts.length - 1] ?? '';
			currentWidth = measureText(current, fontSize);
			continue;
		}
		pushCurrent();
		current = unit.space ? '' : unit.text;
		currentWidth = unit.space ? 0 : unit.width;
	}

	if (current !== '') pushCurrent();
	if (lines.length <= maxLines) return lines;

	const kept = lines.slice(0, maxLines);
	const overflow = lines.slice(maxLines).join(' ');
	const last = kept[maxLines - 1] ?? '';
	kept[maxLines - 1] = truncateToWidth(overflow === '' ? last : `${last} ${overflow}`, fontSize, maxWidth);
	return kept;
}

/** Mean squared deviation from the longest line: lower means more even rag. */
function ragScore(lines: string[], fontSize: number): number {
	const widths = lines.map((line) => measureText(line, fontSize));
	const longest = Math.max(...widths);
	return widths.reduce((total, width) => total + (longest - width) ** 2, 0);
}

/**
 * Greedy wrap with an optional balancing pass.
 *
 * `balance` retries at narrower measures and keeps the attempt with the most
 * even rag, which is what stops a two-line headline from ending on a single
 * orphan character. Line count never changes, so truncation is unaffected.
 */
export function wrapText(
	text: string,
	fontSize: number,
	maxWidth: number,
	maxLines: number,
	balance = false,
): string[] {
	const first = wrapOnce(text, fontSize, maxWidth, maxLines);
	if (!balance || first.length < 2) return first;

	const source = plainText(text);
	const ideal = measureText(source, fontSize) / first.length;
	let best = first;
	let bestScore = ragScore(first, fontSize);

	for (let attempt = 1; attempt <= 4; attempt += 1) {
		const width = Math.max(ideal, Math.round(maxWidth * (1 - attempt * 0.07)));
		if (width >= maxWidth) continue;
		const candidate = wrapOnce(source, fontSize, width, maxLines);
		if (candidate.length !== first.length) continue;
		const score = ragScore(candidate, fontSize);
		if (score < bestScore) {
			best = candidate;
			bestScore = score;
		}
	}
	return best;
}
