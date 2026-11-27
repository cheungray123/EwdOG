/**
 * 版式 demo 渲染器(挑选用,不进生产代码):4 种设计方向 × 中英两个样本,
 * 复用 src/domain/text.ts 的断行引擎和 src/fonts.ts 的按需字体子集。
 * 运行:npx tsx design-demos/render.ts
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import type { CardInput } from '../src/domain/card';
import { escapeXml, wrapText } from '../src/domain/text';
import { loadFonts, type FontSet } from '../src/fonts';

type DemoInput = CardInput & { url: string };

const W = 1200;
const H = 630;
const M = 88;
const CW = W - M * 2;
const PAPER = '#ffffff';
const INK = '#141414';

const GROTESK = "'Helvetica Neue',Inter,Arial,'PingFang SC','Microsoft YaHei',system-ui,sans-serif";
const MONO = "ui-monospace,'SFMono-Regular',Consolas,'Liberation Mono',monospace";

interface Fit {
	size: number;
	line: number;
	lines: string[];
}

function fit(text: string, sizes: number[], width: number, maxLines: number): Fit {
	for (const size of sizes) {
		const lines = wrapText(text, size, width, maxLines, true);
		if (!lines.some((line) => line.endsWith('…'))) return { size, line: Math.round(size * 1.16), lines };
	}
	const size = sizes[sizes.length - 1] as number;
	return { size, line: Math.round(size * 1.16), lines: wrapText(text, size, width, maxLines, true) };
}

function svgOf(body: string[], bg: string): string {
	return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img"><rect width="${W}" height="${H}" fill="${bg}"/>${body.join('')}</svg>`;
}

/** 让标题+描述组在区域内光学居中,夹住两端(沿用现版逻辑)。 */
function centerOffset(top: number, bottom: number, regionTop: number, regionBottom: number): number {
	const offset = (regionTop + regionBottom) / 2 - (top + bottom) / 2;
	return Math.round(Math.min(regionBottom - bottom, Math.max(regionTop - top, offset)));
}

function upper(v: string): string {
	return escapeXml(v).toUpperCase();
}

/** A · 横幅三段型:顶部色带 + 中部标题 + 底部细线元信息 */
function designA(i: DemoInput): string {
	const ACCENT = '#141414';
	const fit1 = fit(i.title, [80, 70, 60], CW, 3);
	const deck = i.description === null ? [] : wrapText(i.description, 26, CW, 2, true);

	const headFirst = 300;
	const headLast = headFirst + (fit1.lines.length - 1) * fit1.line;
	const deckFirst = headLast + 44;
	const off = centerOffset(i.eyebrow === null ? headFirst - fit1.size * 0.72 : 208, deck.length > 0 ? deckFirst + (deck.length - 1) * 38 : headLast, 200, 500);
	const b: string[] = [];

	// 背景图形:右下同心细圆弧,出血裁切
	for (const r of [150, 230, 310, 390]) {
		b.push(`<circle cx="${W}" cy="${H}" r="${r}" fill="none" stroke="#141414" stroke-opacity="0.1" stroke-width="1"/>`);
	}

	// 顶部色带:眉标白字在带内,右侧站点
	b.push(`<rect width="${W}" height="76" fill="${ACCENT}"/>`);
	if (i.eyebrow !== null) b.push(`<text x="${M}" y="47" font-family="${GROTESK}" font-size="17" font-weight="700" letter-spacing="3.6" fill="${PAPER}">${upper(i.eyebrow)}</text>`);
	if (i.site !== null) b.push(`<text x="${W - M}" y="47" text-anchor="end" font-family="${GROTESK}" font-size="17" font-weight="700" fill="${PAPER}" fill-opacity="0.72">${escapeXml(i.site)}</text>`);

	fit1.lines.forEach((line, k) => b.push(`<text x="${M}" y="${headFirst + off + k * fit1.line}" font-family="${GROTESK}" font-size="${fit1.size}" font-weight="700" letter-spacing="-2" fill="${INK}">${escapeXml(line)}</text>`));
	deck.forEach((line, k) => b.push(`<text x="${M}" y="${deckFirst + off + k * 38}" font-family="${GROTESK}" font-size="26" fill="#737373">${escapeXml(line)}</text>`));

	b.push(`<rect x="${M}" y="540" width="${CW}" height="1" fill="#e5e5e5"/>`);
	const note = [i.author, i.read, i.date].filter(Boolean).join(' · ');
	if (note) b.push(`<text x="${M}" y="584" font-family="${MONO}" font-size="16" letter-spacing="0.6" fill="#737373">${escapeXml(note)}</text>`);
	b.push(`<text x="${W - M}" y="584" text-anchor="end" font-family="${MONO}" font-size="16" letter-spacing="0.6" fill="#737373">${escapeXml(i.url)}</text>`);
	return svgOf(b, PAPER);
}

/** B · 终端型:暗底、窗口点、mono 眉标 */
function designB(i: DemoInput): string {
	const BG = '#0a0a0a';
	const FG = '#fafafa';
	const MUT = '#8a8a8a';
	const LINE = '#262626';
	const GREEN = '#a3a3a3';
	const fit1 = fit(i.title, [84, 72, 60], CW, 3);
	const deck = i.description === null ? [] : wrapText(i.description, 26, CW, 2, true);

	const headFirst = 296;
	const headLast = headFirst + (fit1.lines.length - 1) * fit1.line;
	const deckFirst = headLast + 46;
	const top = i.eyebrow === null ? headFirst - fit1.size * 0.72 : 214;
	const off = centerOffset(top, deck.length > 0 ? deckFirst + (deck.length - 1) * 38 : headLast, 180, 490);
	const b: string[] = [];

	// 背景图形:整版点阵网格(终端感)
	for (let gx = 0; gx <= W; gx += 40) {
		for (let gy = 0; gy <= H; gy += 40) {
			b.push(`<circle cx="${gx}" cy="${gy}" r="1.2" fill="#232323"/>`);
		}
	}

	// 窗口三点 + mono 路径（灰阶,去 macOS 彩点）
	(['#3f3f46', '#52525b', '#71717a'] as const).forEach((fill, k) => b.push(`<circle cx="${M + 10 + k * 28}" cy="94" r="7" fill="${fill}"/>`));
	const crumb = `~/${(i.site ?? 'notes').toLowerCase()}${i.date ? '/' + i.date.slice(0, 4) : ''}`;
	b.push(`<text x="${M + 104}" y="100" font-family="${MONO}" font-size="16" fill="${MUT}">${escapeXml(crumb)}</text>`);

	if (i.eyebrow !== null) b.push(`<text x="${M}" y="${196 + off}" font-family="${MONO}" font-size="19" fill="${GREEN}">$ ${escapeXml(i.eyebrow.toLowerCase())}</text>`);
	fit1.lines.forEach((line, k) => b.push(`<text x="${M}" y="${headFirst + off + k * fit1.line}" font-family="${GROTESK}" font-size="${fit1.size}" font-weight="700" letter-spacing="-2" fill="${FG}">${escapeXml(line)}</text>`));
	deck.forEach((line, k) => b.push(`<text x="${M}" y="${deckFirst + off + k * 38}" font-family="${GROTESK}" font-size="26" fill="${MUT}">${escapeXml(line)}</text>`));

	b.push(`<rect x="${M}" y="542" width="${CW}" height="1" fill="${LINE}"/>`);
	const note = [i.author, i.read, i.date].filter(Boolean).join(' · ');
	if (note) b.push(`<text x="${M}" y="586" font-family="${MONO}" font-size="16" letter-spacing="0.6" fill="${MUT}">$ ${escapeXml(note)}</text>`);
	b.push(`<text x="${W - M}" y="586" text-anchor="end" font-family="${MONO}" font-size="16" letter-spacing="0.6" fill="${MUT}">${escapeXml(i.url)}</text>`);
	return svgOf(b, BG);
}

/** C · 杂志色块型:整版深墨绿 + 琥珀 accent + 超大标题 */
function designC(i: DemoInput): string {
	const BG = '#141414';
	const FG = '#fafafa';
	const MUT = '#a3a3a3';
	const AMBER = '#fafafa';
	const fit1 = fit(i.title, [92, 78, 64], CW, 3);
	const deck = i.description === null ? [] : wrapText(i.description, 26, CW, 2, true);

	const headFirst = 296;
	const headLast = headFirst + (fit1.lines.length - 1) * fit1.line;
	const deckFirst = headLast + 46;
	const top = i.eyebrow === null ? headFirst - fit1.size * 0.72 : 150;
	const off = centerOffset(top, deck.length > 0 ? deckFirst + (deck.length - 1) * 38 : headLast, 170, 490);
	const b: string[] = [];

	// 背景图形:巨型描边字水印,出血裁切
	const watermark = (i.site ?? 'OG').toUpperCase();
	b.push(`<text x="${W - 40}" y="${H - 24}" text-anchor="end" font-family="${GROTESK}" font-size="300" font-weight="700" letter-spacing="-10" fill="none" stroke="#fafafa" stroke-opacity="0.1" stroke-width="1.5">${escapeXml(watermark)}</text>`);

	b.push(`<rect x="${M}" y="84" width="44" height="4" fill="${AMBER}"/>`);
	if (i.eyebrow !== null) b.push(`<text x="${M}" y="126" font-family="${GROTESK}" font-size="15" font-weight="700" letter-spacing="3.4" fill="${FG}">${upper(i.eyebrow)}</text>`);
	if (i.site !== null) b.push(`<text x="${W - M}" y="126" text-anchor="end" font-family="${GROTESK}" font-size="18" font-weight="700" fill="${MUT}">${escapeXml(i.site)}</text>`);

	fit1.lines.forEach((line, k) => b.push(`<text x="${M}" y="${headFirst + off + k * fit1.line}" font-family="${GROTESK}" font-size="${fit1.size}" font-weight="700" letter-spacing="-2" fill="${FG}">${escapeXml(line)}</text>`));
	deck.forEach((line, k) => b.push(`<text x="${M}" y="${deckFirst + off + k * 38}" font-family="${GROTESK}" font-size="26" fill="${MUT}">${escapeXml(line)}</text>`));

	b.push(`<rect x="${M}" y="544" width="180" height="6" fill="${AMBER}"/>`);
	const note = [i.author, i.read, i.date].filter(Boolean).join(' · ');
	if (note) b.push(`<text x="${M}" y="588" font-family="${MONO}" font-size="16" letter-spacing="0.6" fill="${FG}">${escapeXml(note)}</text>`);
	b.push(`<text x="${W - M}" y="588" text-anchor="end" font-family="${MONO}" font-size="16" letter-spacing="0.6" fill="${MUT}">${escapeXml(i.url)}</text>`);
	return svgOf(b, BG);
}

/** D · 极简留白型:大字标题 + accent 短下划线,几乎无装饰 */
function designD(i: DemoInput): string {
	const fit1 = fit(i.title, [96, 80, 66], CW, 3);
	const deck = i.description === null ? [] : wrapText(i.description, 26, CW, 2, true);

	const headFirst = 288;
	const headLast = headFirst + (fit1.lines.length - 1) * fit1.line;
	const deckFirst = headLast + 48;
	const off = centerOffset(headFirst - fit1.size * 0.72, deck.length > 0 ? deckFirst + (deck.length - 1) * 38 : headLast, 160, 480);
	const b: string[] = [];

	// 背景图形:右上斜细线组(hatch)
	for (let k = 0; k < 9; k++) {
		const x0 = W - 460 + k * 26;
		b.push(`<line x1="${x0}" y1="0" x2="${x0 + 240}" y2="240" stroke="#141414" stroke-opacity="0.09" stroke-width="1"/>`);
	}

	const crumb = i.site ?? '';
	if (crumb) b.push(`<text x="${M}" y="94" font-family="${MONO}" font-size="15" letter-spacing="0.8" fill="#737373">${escapeXml(crumb)}</text>`);
	b.push(`<rect x="${M}" y="122" width="72" height="5" fill="#141414"/>`);

	fit1.lines.forEach((line, k) => b.push(`<text x="${M}" y="${headFirst + off + k * fit1.line}" font-family="${GROTESK}" font-size="${fit1.size}" font-weight="700" letter-spacing="-2.5" fill="${INK}">${escapeXml(line)}</text>`));
	deck.forEach((line, k) => b.push(`<text x="${M}" y="${deckFirst + off + k * 38}" font-family="${GROTESK}" font-size="26" fill="#737373">${escapeXml(line)}</text>`));

	const note = [i.author, i.read, i.date].filter(Boolean).join(' · ');
	if (note) b.push(`<text x="${M}" y="590" font-family="${MONO}" font-size="16" letter-spacing="0.6" fill="#737373">${escapeXml(note)}</text>`);
	b.push(`<text x="${W - M}" y="590" text-anchor="end" font-family="${MONO}" font-size="16" letter-spacing="0.6" fill="#737373">${escapeXml(i.url)}</text>`);
	return svgOf(b, PAPER);
}

const DESIGNS: Record<string, (i: DemoInput) => string> = { a: designA, b: designB, c: designC, d: designD };

const SAMPLES: Record<string, DemoInput> = {
	cn: {
		title: '标题排到版心，其余留给空白',
		description: '左侧一条实色脊背，右边满高品牌块，缩略图里一眼认出。',
		eyebrow: '技术',
		site: '暮色博客',
		date: '2026-11-28',
		author: '陈文',
		read: '8 分钟',
		url: 'og-cards.dev/notes/2026/og-images',
		theme: 'paper',
	},
	en: {
		title: 'Create beautiful OG images for free.',
		description: 'Open source tool trusted by developers worldwide.',
		eyebrow: 'article',
		site: "Ray's Blog",
		date: '2026-11-28',
		author: 'Alex Chen',
		read: '8 min read',
		url: 'og-cards.dev/blog/og-images-for-free',
		theme: 'paper',
	},
};

async function materialise(fontSet: FontSet): Promise<string[]> {
	const dir = join(tmpdir(), 'og-cards-demo-fonts');
	await mkdir(dir, { recursive: true });
	const paths: string[] = [];
	for (const font of fontSet.fonts) {
		const path = join(dir, `demo-${fontSet.key}-${font.weight}.ttf`);
		await writeFile(path, new Uint8Array(font.data));
		paths.push(path);
	}
	return paths;
}

const samples = Object.entries(SAMPLES);
const allChars = new Set<string>();
	for (const [, input] of samples) {
		for (const value of [input.title, input.description, input.site, input.site?.toUpperCase(), input.date, input.eyebrow, input.eyebrow?.toUpperCase(), input.author, input.read, input.url, '~/', '$', '·', '…', 'OG']) {
			if (value) for (const ch of value) allChars.add(ch);
		}
	}

const fontSet = await loadFonts([...allChars], { remote: true });
console.log('fonts:', fontSet.source, fontSet.family);
const fontFiles = await materialise(fontSet);

for (const [sampleName, input] of samples) {
	for (const [name, render] of Object.entries(DESIGNS)) {
		// 每种设计都用同一套字体栈(resvg 只认文件,命名族保持一致)
		const svg = render(input).replaceAll('og-cards-sans', fontSet.family);
		const png = new Resvg(svg, {
			fitTo: { mode: 'width', value: W },
			font: { loadSystemFonts: false, fontFiles, defaultFontFamily: fontSet.family },
		}).render().asPng();
		await writeFile(new URL(`./${name}-${sampleName}.png`, import.meta.url), png);
		console.log(`wrote ${name}-${sampleName}.png`, png.byteLength, 'bytes');
	}
}
