import { writeFile } from 'node:fs/promises';
import { renderCardPng } from '../src/png.ts';
const full = {
	title: '标题排到版心，其余留给空白',
	description: '顶部色带认人，中部大标题，底部一行元信息。',
	site: '暮色博客',
	date: '2026-11-28',
	eyebrow: '技术',
	author: '陈文',
	read: '8 分钟',
	url: 'https://og-cards.dev/notes/2026/og-images',
	theme: 'paper' as const,
};
const paper = await renderCardPng(full);
await writeFile(new URL('./prod-paper.png', import.meta.url), paper.png);
console.log('paper:', paper.fontSource, paper.png.byteLength);
const ink = await renderCardPng({ ...full, theme: 'ink' });
await writeFile(new URL('./prod-ink.png', import.meta.url), ink.png);
console.log('ink:', ink.fontSource, ink.png.byteLength);
