import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { createApp } from '../src/routes';

/**
 * 本地预览:EdgeOne 没有本地 Node Functions 模拟器,这里就是开发版的
 * `cloud-functions/[[default]].ts` —— 标准 fetch 桥,监听 8787。改代码由
 * `tsx watch` 自动重启。`npm run dev` 后打开 http://127.0.0.1:8787。
 */

const PORT = Number(process.env['PORT'] ?? 8787);
const app = createApp();

createServer(async (req, res) => {
	const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
	const headers = new Headers();
	for (const [name, value] of Object.entries(req.headers)) {
		if (value === undefined) continue;
		if (Array.isArray(value)) {
			for (const item of value) headers.append(name, item);
			continue;
		}
		headers.set(name, value);
	}

	let response: Response;
	try {
		response = await app.fetch(new Request(url, { method: req.method ?? 'GET', headers }));
	} catch (error) {
		console.error('fetch-bridge-failed', { message: error instanceof Error ? error.message : 'unknown' });
		response = new Response(JSON.stringify({ error: 'INTERNAL', status: 500 }), {
			status: 500,
			headers: { 'content-type': 'application/json; charset=utf-8' },
		});
	}

	res.statusCode = response.status;
	response.headers.forEach((value, name) => {
		if (name === 'set-cookie') return;
		res.setHeader(name, value);
	});

	const body = Buffer.from(await response.arrayBuffer());
	if (body.byteLength > 0 && !res.hasHeader('content-length')) {
		res.setHeader('content-length', String(body.byteLength));
	}
	res.end(body.byteLength === 0 ? undefined : body);
}).listen(PORT, () => {
	console.log(`og-cards dev → http://127.0.0.1:${PORT}`);
});
