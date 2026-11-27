export interface LandingOptions {
	/** Image endpoint the live preview points at. */
	cardPath?: string;
	/** One-line note in the footer, where the platform's limits differ. */
	note?: string;
	/** Hosting platform, named in the page copy. */
	platform?: string;
	/** What the image endpoint is made of. */
	blurb?: string;
}

/** Self-contained documentation page: no build step, no external asset, no framework. */
export function landingHtml(origin: string, options: LandingOptions = {}): string {
	const cardPath = options.cardPath ?? '/card.png';
	const note = options.note ?? '要 PNG 加 /card.png，要矢量加 /card.svg。';
	const platform = options.platform ?? 'EdgeOne Cloud Functions';
	const blurb = options.blurb ?? '默认输出 PNG，也可要 SVG；字体按卡片内容按需取子集。';
	const preview = new URL(cardPath, origin).toString();
	const sample = `${preview}?${new URLSearchParams({
		title: 'Create beautiful OG images for free.',
		description: 'Open source tool trusted by developers worldwide',
		site: 'og-cards',
		date: '2026-11-24',
		eyebrow: 'TECHNOLOGY',
		author: 'Alex Chen',
		read: '8 min read',
	}).toString()}`;
	return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>og-cards</title>
<meta name="description" content="Open Graph 卡片与 og:* 元数据接口，运行在 ${platform} 上。">
<meta property="og:type" content="website">
<meta property="og:title" content="og-cards">
<meta property="og:description" content="Open Graph 卡片与 og:* 元数据接口，运行在 ${platform} 上。">
<meta property="og:image" content="${sample}">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><rect width='16' height='16' fill='%23a4472a'/></svg>">
<style>
:root{--bg:#fbfaf7;--ink:#1a1a18;--muted:#6b6a63;--rule:#ded9cf;--accent:#a4472a}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.65 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",system-ui,sans-serif}
main{max-width:1040px;margin:0 auto;padding:64px 28px 96px}
h1,h2{font-family:"Iowan Old Style","Source Serif Pro",Georgia,"Songti SC",serif;font-weight:600;letter-spacing:-.01em}
h1{font-size:34px;margin:0 0 6px}
h2{font-size:20px;margin:56px 0 14px;padding-top:22px;border-top:1px solid var(--rule)}
.sub{color:var(--muted);margin:0 0 8px;max-width:64ch}
a{color:var(--accent);text-underline-offset:2px}
code,pre,input.url,textarea{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:13px}
pre{background:#f4f1ea;border:1px solid var(--rule);padding:14px 16px;overflow:auto;max-height:300px;margin:12px 0 0}
.split{display:grid;grid-template-columns:minmax(300px,380px) 1fr;gap:28px;align-items:start;margin-top:22px}
@media (max-width:880px){.split{grid-template-columns:1fr}}
fieldset{border:0;margin:0;padding:0}
label{display:block;font-size:12px;color:var(--muted);margin:14px 0 5px}
input,textarea,select{width:100%;background:#fff;border:1px solid var(--rule);color:var(--ink);font:inherit;font-size:14px;padding:8px 10px;border-radius:2px}
input:focus,textarea:focus,select:focus{outline:1px solid var(--accent);border-color:var(--accent)}
.row{display:grid;grid-template-columns:1fr 1fr;gap:14px}
figure{margin:0}
figure img{display:block;width:100%;height:auto;border:1px solid var(--rule)}
figcaption{color:var(--muted);font-size:12px;margin-top:8px}
button{font:inherit;font-size:14px;padding:7px 13px;border:1px solid var(--rule);background:#fff;color:var(--ink);border-radius:2px;cursor:pointer}
button.primary{background:var(--accent);border-color:var(--accent);color:#fff}
button:hover{border-color:var(--accent)}
.inline{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:14px}
.inline input.url{flex:1;min-width:220px;margin:0}
table{width:100%;border-collapse:collapse;font-size:14px;margin-top:8px}
th,td{text-align:left;padding:9px 12px 9px 0;border-bottom:1px solid var(--rule);vertical-align:top}
th{font-weight:600;color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.06em}
footer{margin-top:56px;padding-top:18px;border-top:1px solid var(--rule);color:var(--muted);font-size:13px}
</style>
</head>
<body>
<main>
<h1>og-cards</h1>
<p class="sub">把标题排成一张 1200×630 的卡片，或者读取任意页面的 <code>og:*</code> 元数据。运行在 ${platform} 上，${blurb}</p>

<div class="split">
  <form id="form" onsubmit="return false">
    <fieldset>
      <label for="title">标题</label>
      <input id="title" value="Create beautiful OG images for free." maxlength="160">
      <label for="description">描述</label>
      <textarea id="description" rows="2" maxlength="300">Open source tool trusted by developers worldwide</textarea>
      <div class="row">
        <div><label for="eyebrow">标签</label><input id="eyebrow" value="TECHNOLOGY" maxlength="24"></div>
        <div><label for="date">日期</label><input id="date" value="2026-11-24" maxlength="32"></div>
      </div>
      <div class="row">
        <div><label for="author">作者</label><input id="author" value="Alex Chen" maxlength="40"></div>
        <div><label for="read">阅读时长</label><input id="read" value="8 min read" maxlength="16"></div>
      </div>
      <label for="site">站点名（右侧色块）</label><input id="site" value="og-cards" maxlength="60">
      <label for="theme">配色</label>
      <select id="theme"><option value="paper">paper</option><option value="ink">ink</option></select>
      <div class="inline">
        <button class="primary" id="copy">复制链接</button>
        <button id="open">打开 SVG</button>
      </div>
    </fieldset>
  </form>

  <figure>
    <img id="img" alt="卡片预览" src="${sample}">
    <figcaption><span id="caption">paper</span> · 1200×630</figcaption>
    <pre id="snippet"></pre>
  </figure>
</div>

<h2>元数据</h2>
<p class="sub">抓取一个公网页面，按 <code>og:*</code> → <code>twitter:*</code> → HTML 的顺序取值。</p>
<div class="inline">
  <input class="url" id="probe" placeholder="https://example.com/post">
  <button class="primary" id="probeBtn">读取</button>
</div>
<pre id="probeOut">输入网址后在这里显示 JSON。</pre>

<h2>接口</h2>
<table>
<tr><th>路由</th><th>说明</th></tr>
<tr><td><code>GET ${cardPath}</code></td><td><code>title</code>（必填，≤160）、<code>description</code>（≤300）、<code>site</code>（≤60）、<code>date</code>（≤32）、<code>eyebrow</code>（≤24）、<code>author</code>（≤40）、<code>read</code>（≤16）、<code>theme</code>=paper|ink。带强 ETag，支持 304 与 HEAD。</td></tr>
<tr><td><code>GET /og.json</code></td><td><code>?url=</code> 公网地址。返回 title / description / image / siteName / canonical / icon / source / warnings，边缘缓存 10 分钟。</td></tr>
<tr><td><code>GET /health</code></td><td>存活检查。</td></tr>
</table>

<footer>只接受 http 与 https 的公网地址；内网、回环、单段主机名和非常规端口一律拒绝。${note}</footer>
</main>
<script>
(() => {
  const $ = (id) => document.getElementById(id);
  const fields = ['title', 'description', 'eyebrow', 'date', 'author', 'read', 'site', 'theme'];
  const build = () => {
    const p = new URLSearchParams();
    for (const key of fields) {
      const value = $(key).value.trim();
      if (value) p.set(key, value);
    }
    return p.toString();
  };
  let timer = 0;
  const refresh = () => {
    const qs = build();
    const url = '${cardPath}' + (qs ? '?' + qs : '');
    $('img').src = url;
    $('caption').textContent = $('theme').value;
    $('snippet').textContent = '<meta property="og:image" content="' + location.origin + url + '">';
  };
  for (const key of fields) {
    $(key).addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(refresh, 160); });
    $(key).addEventListener('change', refresh);
  }
  $('copy').onclick = async () => {
    const text = location.origin + '${cardPath}?' + build();
    try { await navigator.clipboard.writeText(text); $('copy').textContent = '已复制'; }
    catch { $('snippet').textContent = text; }
    setTimeout(() => { $('copy').textContent = '复制链接'; }, 1400);
  };
  $('open').onclick = () => window.open('${cardPath}?' + build(), '_blank', 'noopener');
  $('probeBtn').onclick = async () => {
    const target = $('probe').value.trim();
    if (!target) return;
    $('probeOut').textContent = '读取中…';
    try {
      const res = await fetch('/og.json?url=' + encodeURIComponent(target));
      $('probeOut').textContent = JSON.stringify(await res.json(), null, 2);
    } catch (error) {
      $('probeOut').textContent = '请求失败：' + error;
    }
  };
  refresh();
})();
</script>
</body>
</html>`;
}
