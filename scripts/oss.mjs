/**
 * 阿里云 OSS 上传工具。图片会自动转正、压缩到 2400 像素以内并清除拍摄信息（含定位），再登记尺寸。
 *
 *   npm run oss -- <本地文件或文件夹> <OSS 目录>            上传，公开可读
 *   npm run oss -- <本地文件或文件夹> <OSS 目录> --private  上传，仅持有密钥者可读
 *   npm run oss -- --list [前缀]                            查看已有文件
 *   npm run oss -- --sync                                   把 public/media 里的图片搬到 OSS，并改写条目中的引用
 *   npm run oss -- --check [网站地址]                       以访客身份检查读写策略（不需要密钥，也不会写入文件）
 *
 * 密钥从环境变量或项目根目录的 .env 读取（.env 不会提交到仓库）：
 *   OSS_ACCESS_KEY_ID=...
 *   OSS_ACCESS_KEY_SECRET=...
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');
const { bucket, region, site } = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/oss.json'), 'utf8'));
const HOST = `${bucket}.oss-${region}.aliyuncs.com`;
const SIZES = path.join(ROOT, 'src/data/oss-images.json');

const envFile = process.env.OSS_ENV_FILE ?? path.join(ROOT, '.env');
const fromFile = fs.existsSync(envFile)
  ? Object.fromEntries([...fs.readFileSync(envFile, 'utf8').matchAll(/^\s*(OSS_\w+)\s*=\s*(.*?)\s*$/gm)].map((m) => [m[1], m[2]]))
  : {};
const ID = process.env.OSS_ACCESS_KEY_ID ?? fromFile.OSS_ACCESS_KEY_ID;
const SECRET = process.env.OSS_ACCESS_KEY_SECRET ?? fromFile.OSS_ACCESS_KEY_SECRET;

const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', pdf: 'application/pdf' };
const ext = (f) => path.extname(f).slice(1).toLowerCase();

// ---------- 签名（OSS V4） ----------
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
async function request(method, key, { query = {}, headers = {}, body } = {}, attempt = 1) {
  const now = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = now.slice(0, 8);
  const scope = `${day}/${region}/oss/aliyun_v4_request`;
  const h = { 'x-oss-date': now, 'x-oss-content-sha256': 'UNSIGNED-PAYLOAD', ...headers };
  const signed = Object.keys(h).filter((k) => k === 'content-type' || k.startsWith('x-oss-')).sort();
  const qs = Object.entries(query).map(([k, v]) => (v === '' ? enc(k) : `${enc(k)}=${enc(String(v))}`)).sort().join('&');
  const uri = '/' + key.split('/').map(enc).join('/');
  const canonical = [method, `/${bucket}${uri}`, qs, ...signed.map((k) => `${k}:${h[k]}`), '', '', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['OSS4-HMAC-SHA256', now, scope, crypto.createHash('sha256').update(canonical).digest('hex')].join('\n');
  const secret = [day, region, 'oss', 'aliyun_v4_request'].reduce(hmac, 'aliyun_v4' + SECRET);
  h.authorization = `OSS4-HMAC-SHA256 Credential=${ID}/${scope},Signature=${hmac(secret, toSign).toString('hex')}`;
  let r;
  try {
    r = await fetch(`https://${HOST}${uri}${qs ? '?' + qs : ''}`, { method, headers: h, body });
  } catch (e) {
    // 大文件偶尔会断线，稍等后重传
    if (attempt >= 5) throw e;
    await new Promise((ok) => setTimeout(ok, 1500 * attempt));
    return request(method, key, { query, headers, body }, attempt + 1);
  }
  if (!r.ok) {
    const x = await r.text();
    throw new Error(`${r.status} ${x.match(/<Code>(.*?)</)?.[1] ?? ''} ${x.match(/<Message>(.*?)</)?.[1] ?? ''}`);
  }
  return r;
}

async function list(prefix = '') {
  const out = [];
  let token;
  do {
    const x = await (await request('GET', '', { query: { 'list-type': 2, 'max-keys': 1000, prefix, ...(token && { 'continuation-token': token }) } })).text();
    for (const [, c] of x.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) out.push({ key: c.match(/<Key>(.*?)</)[1], size: Number(c.match(/<Size>(\d+)/)[1]) });
    token = x.match(/<NextContinuationToken>(.*?)</)?.[1];
  } while (token);
  return out;
}

// ---------- 上传 ----------
const sizes = fs.existsSync(SIZES) ? JSON.parse(fs.readFileSync(SIZES, 'utf8')) : {};
const saveSizes = () => fs.writeFileSync(SIZES, JSON.stringify(Object.fromEntries(Object.entries(sizes).sort(([a], [b]) => (a < b ? -1 : 1))), null, 2) + '\n');

/** 照片统一转正、限制尺寸并去掉拍摄信息；本来就合规的原样上传，不再压缩一次 */
async function prepare(file) {
  const buf = fs.readFileSync(file);
  const e = ext(file);
  if (!['jpg', 'jpeg', 'png', 'webp'].includes(e)) return { body: buf };
  const m = await sharp(buf).metadata();
  if (!m.exif && !m.xmp && !m.iptc && (m.orientation ?? 1) === 1 && Math.max(m.width, m.height) <= 2400) return { body: buf, size: [m.width, m.height] };
  const img = sharp(buf).rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true });
  const { data, info } = await (e === 'png' ? img.png({ compressionLevel: 9, palette: true }) : e === 'webp' ? img.webp({ quality: 86 }) : img.jpeg({ quality: 88, mozjpeg: true })).toBuffer({ resolveWithObject: true });
  return { body: data, size: [info.width, info.height] };
}

async function put(file, key, isPrivate) {
  const { body, size } = isPrivate ? { body: fs.readFileSync(file) } : await prepare(file);
  await request('PUT', key, {
    body,
    headers: {
      'content-type': TYPES[ext(file)] ?? 'application/octet-stream',
      'x-oss-object-acl': isPrivate ? 'private' : 'default',
      ...(!isPrivate && { 'cache-control': 'public, max-age=2592000' }),
    },
  });
  if (size) sizes[key] = size;
  console.log(`${(body.length / 1024).toFixed(0).padStart(8)} KB  ${isPrivate ? '（私有）' : `oss:${key}`}${isPrivate ? key : ''}`);
}

const walk = (p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p).filter((f) => !f.startsWith('.')).flatMap((f) => walk(path.join(p, f))) : [p]);
async function pool(jobs, n = 4) {
  const queue = [...jobs];
  await Promise.all(Array.from({ length: n }, async () => { for (let j; (j = queue.shift()); ) await j(); }));
}

// ---------- 策略自检 ----------
/** 不带签名地访问，看到的就是任何访客能看到的 */
async function check() {
  const home = (rest[0] ?? site).replace(/\/$/, '');
  /** 默认带上网站来源（Referer）：来源可以伪造，不带的话会先被防盗链拦下，看不出读写权限本身是否安全 */
  const visit = async (uri, { headers, direct, ...init } = {}, attempt = 1) => {
    try {
      const res = await fetch(`https://${HOST}${uri}`, { ...init, headers: { ...(!direct && { referer: `${home}/` }), ...headers } });
      const code = res.ok ? '' : (await res.text()).match(/<Code>(.*?)</)?.[1];
      return { ok: res.ok, status: res.status, code };
    } catch (e) {
      if (attempt < 4) return new Promise((r) => setTimeout(r, 600 * attempt)).then(() => visit(uri, { headers, direct, ...init }, attempt + 1));
      console.log(`✗ 连不上 OSS（${e.cause?.code ?? e.message}），请检查网络后重试`);
      process.exit(1);
    }
  };
  const say = (pass, good, bad) => console.log(pass ? `✓ ${good}` : `✗ ${bad}`);

  const image = `/${Object.keys(sizes)[0].split('/').map(enc).join('/')}?x-oss-process=image/resize,w_64`;
  const read = await visit(image);
  say(read.ok, '访客在网站上能看到图片和视频', `访客在网站上看不到图片和视频（${read.status} ${read.code}）：读写权限应为“公共读”，防盗链白名单里要有 ${home}`);

  const direct = await visit(image, { direct: true });
  say(!direct.ok, '直接打开文件地址会被拒绝', '直接打开视频地址就能下载：请到 OSS 控制台，数据安全 → 防盗链，按 README 设置，空 Referer 选“不允许”');

  // 故意附上错误的校验值：有写入权限时 OSS 报校验错误，没有权限时报拒绝访问，两种情况都不会存下文件
  const write = await visit('/_check/write-test.txt', { method: 'PUT', body: 'test', headers: { 'content-md5': crypto.createHash('md5').update('other').digest('base64'), 'x-oss-forbid-overwrite': 'true' } });
  say(write.code === 'AccessDenied', '访客不能上传或覆盖文件', '任何人都可以上传和覆盖文件：请到 OSS 控制台，权限控制 → 读写权限，改为“公共读”');

  const listing = await visit('/?list-type=2&max-keys=1');
  say(!listing.ok, '访客不能列出文件清单', '访客可以列出全部文件：请检查 Bucket 授权策略，去掉对所有账号的 ListObjects 授权');

  if (!ID || !SECRET) return console.log('· 没有找到密钥，跳过对私有归档的检查');
  const [file] = await list('archive/');
  if (file) {
    const hidden = await visit('/' + file.key.split('/').map(enc).join('/'), { method: 'GET', headers: { range: 'bytes=0-0' } });
    say(!hidden.ok, '访客打不开 archive/ 里的私有归档', 'archive/ 里的文件可以公开访问：请在 OSS 控制台把它们的读写权限设为“私有”');
  }
}

// ---------- 命令 ----------
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const rest = args.filter((a) => !a.startsWith('--'));
if (flags.has('--check')) {
  await check();
  process.exit(0);
}
if (!ID || !SECRET) {
  console.error('没有找到密钥。请在项目根目录新建 .env，写入两行：\nOSS_ACCESS_KEY_ID=…\nOSS_ACCESS_KEY_SECRET=…');
  process.exit(1);
}

if (flags.has('--list')) {
  const all = await list(rest[0]);
  for (const o of all) console.log(`${(o.size / 1024).toFixed(0).padStart(8)} KB  ${o.key}`);
  console.log(`共 ${all.length} 个文件，${(all.reduce((s, o) => s + o.size, 0) / 1e6).toFixed(1)} MB`);
} else if (flags.has('--sync')) {
  const dir = path.join(ROOT, 'public/media');
  const files = fs.existsSync(dir) ? walk(dir) : [];
  await pool(files.map((f) => () => put(f, path.relative(dir, f).split(path.sep).join('/'), false)));
  let changed = 0;
  for (const md of walk(path.join(ROOT, 'src/content'))) {
    const s = fs.readFileSync(md, 'utf8');
    const t = files.reduce((x, f) => { const k = path.relative(dir, f).split(path.sep).join('/'); return x.replaceAll(`/media/${k}`, `oss:${k}`); }, s);
    if (t !== s) { fs.writeFileSync(md, t); changed++; }
  }
  saveSizes();
  console.log(`已上传 ${files.length} 张图片，改写 ${changed} 个条目。确认网站显示正常后，可以删除 public/media 里的原文件。`);
} else if (rest.length === 2) {
  const [from, to] = rest;
  const base = fs.statSync(from).isDirectory() ? from : path.dirname(from);
  const files = walk(from);
  await pool(files.map((f) => () => put(f, path.posix.join(to === '.' ? '' : to, path.relative(base, f).split(path.sep).join('/')), flags.has('--private'))), files.some((f) => fs.statSync(f).size > 2e7) ? 1 : 4);
  if (!flags.has('--private')) saveSizes();
  console.log(`完成，共 ${files.length} 个文件`);
} else {
  console.log(fs.readFileSync(import.meta.filename, 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, ''));
}
