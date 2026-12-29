/** 成员填报：表单 ⇄ 数据文件。载入已有条目时保留表单未涉及的字段，导出不会丢内容 */
import { FOLDER, FORMS, ID_FIELD, type Field, type Kind } from '../lib/forms';
import { isConference, nameKey, parseBibtex, slug, splitAuthors, venueOf } from '../lib/bibtex.mjs';
import { toMarkdown } from '../lib/yaml.mjs';
import { zip } from '../lib/zip';
import { resized } from '../lib/oss';
import { copy, notify } from './dialogs';

type Data = Record<string, any>;
interface Entry {
  file: string;
  data: Data;
  body: string;
}
type Bytes = Uint8Array<ArrayBuffer>;
type Store = Record<Kind, Entry[]> & { repo: { repoUrl: string; branch: string } };

const store: Store = JSON.parse(document.getElementById('store')!.textContent!);
const root = document.querySelector<HTMLElement>('[data-submit]')!;
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = root) => r.querySelector<T>(s)!;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = root) => [...r.querySelectorAll<T>(s)];

/** 输出时的字段顺序，与 src/content.config.ts 保持一致 */
const ORDER: Record<Kind, string[]> = {
  member: ['memberId', 'name', 'enName', 'role', 'title', 'enrollmentYear', 'graduationYear', 'destination', 'order', 'avatar', 'researchInterests', 'bioSummary', 'email', 'office', 'education', 'honors', 'links'],
  output: ['outputId', 'title', 'enTitle', 'category', 'subType', 'year', 'date', 'researchArea', 'featured', 'authors', 'venue', 'venueShort', 'issue', 'indexing', 'doi', 'pdfUrl', 'pdfNote', 'arxiv', 'codeUrl', 'projectUrl', 'codeNumber', 'certificateNumber', 'legalStatus', 'version', 'cover', 'videoUrl', 'videoBvid', 'videoTitle', 'abstract', 'summary', 'highlights', 'bibtex'],
  activity: ['activityId', 'title', 'category', 'date', 'year', 'location', 'eventBadge', 'featured', 'summary', 'cover', 'gallery', 'videoUrl', 'videoBvid', 'videoTitle', 'participants'],
};

let kind: Kind = 'member';
let bibRaw = '';
const base: Record<Kind, Entry | null> = { member: null, output: null, activity: null };
const images: Record<Kind, Map<string, { bytes: Bytes; url: string }>> = { member: new Map(), output: new Map(), activity: new Map() };

const form = () => $<HTMLFormElement>(`[data-form="${kind}"]`);
const fields = (): Field[] => FORMS[kind].flatMap((g) => g.fields);
const control = (key: string) => form().querySelector<HTMLInputElement>(`[data-k="${key}"]`);
const value = (key: string) => control(key)?.value.trim() ?? '';
const get = (o: Data, path: string) => path.split('.').reduce<any>((v, p) => v?.[p], o);
const isPaper = (category: string) => category === 'paper' || category === 'teaching';
const offstage = (f: Field, category: string) => Boolean(f.only) && (f.only === 'paper') !== isPaper(category);

function set(o: Data, path: string, v: unknown) {
  const keys = path.split('.');
  const last = keys.pop()!;
  let t = o;
  for (const key of keys) t = t[key] = { ...(t[key] ?? {}) };
  if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) delete t[last];
  else t[last] = v;
}

// ---------- 可增删的行 ----------
const clone = (box: Element) => (box.querySelector('template')!.content.cloneNode(true) as DocumentFragment).firstElementChild as HTMLElement;
const renumber = (list: Element) => $$('[data-n]', list).forEach((n, i) => (n.textContent = String(i + 1)));
const syncAuthor = (row: Element) =>
  $('[data-c=name]', row).classList.toggle('hidden', Boolean($<HTMLSelectElement>('[data-c=memberId]', row).value));

function addRow(list: HTMLElement, data: Data = {}) {
  const row = clone(list);
  for (const c of $$<HTMLInputElement>('[data-c]', row)) {
    const v = data[c.dataset.c!];
    if (c.type === 'checkbox') c.checked = Boolean(v);
    else if (v !== undefined) c.value = String(v);
  }
  if (list.dataset.list === 'authors') {
    if (!data.memberId && data.name) $<HTMLSelectElement>('[data-c=memberId]', row).value = '';
    syncAuthor(row);
  }
  $('[data-rows]', list).append(row);
  renumber(list);
  return row;
}
const rowsOf = (list: Element): Data[] =>
  $$('[data-row]', list).map((r) =>
    Object.fromEntries($$<HTMLInputElement>('[data-c]', r).map((c) => [c.dataset.c!, c.type === 'checkbox' ? c.checked : c.value.trim()])),
  );

// ---------- 图片：在浏览器内缩放为 JPEG ----------
async function shrink(file: File, square: boolean): Promise<Bytes> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  if (square) {
    const s = Math.min(bmp.width, bmp.height);
    c.width = c.height = Math.min(800, s);
    g.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) * 0.3, s, s, 0, 0, c.width, c.height); // 人像头部通常偏上
  } else {
    const k = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
  }
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), 'image/jpeg', 0.86));
  return new Uint8Array(await blob.arrayBuffer());
}
function keep(path: string, bytes: Bytes) {
  const old = images[kind].get(path);
  if (old) URL.revokeObjectURL(old.url);
  images[kind].set(path, { bytes, url: URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })) });
}
const preview = (path: string) => images[kind].get(path)?.url ?? resized(path, 480);

function showPhoto(box: HTMLElement, path?: string) {
  const img = $<HTMLImageElement>('img', box);
  box.dataset.value = path ?? '';
  img.classList.toggle('hidden', !path);
  if (path) img.src = preview(path);
  $('[data-path]', box).textContent = path ?? '';
  $('[data-clear]', box).hidden = !path;
}
function addPhoto(box: HTMLElement, p: { src: string; caption?: string }) {
  const row = clone(box);
  row.dataset.src = p.src;
  $<HTMLImageElement>('img', row).src = preview(p.src);
  $<HTMLInputElement>('[data-c=caption]', row).value = p.caption ?? '';
  $('[data-path]', row).textContent = p.src;
  $('[data-rows]', box).append(row);
}
/** 标记封面：指定的那张，没有则取第一张 */
function markCover(box: HTMLElement, src = box.dataset.cover) {
  const rows = $$('[data-row]', box);
  const pick = rows.find((r) => r.dataset.src === src) ?? rows[0];
  box.dataset.cover = pick?.dataset.src ?? '';
  for (const r of rows) {
    const b = $('[data-cover]', r);
    b.setAttribute('aria-pressed', String(r === pick));
    b.textContent = r === pick ? '封面' : '设为封面';
  }
}

// ---------- 表单 → 数据 ----------
function collect(): { data: Data; body: string } {
  const data: Data = structuredClone(base[kind]?.data ?? {});
  const category = value('category');
  const split = (v: string, by: RegExp) => v.split(by).map((s) => s.trim()).filter(Boolean);

  for (const f of fields()) {
    if (f.type === 'body') continue;
    if (offstage(f, category)) {
      set(data, f.k, undefined);
      continue;
    }
    const el = control(f.k);
    switch (f.type) {
      case 'check':
        if (el!.checked) data[f.k] = true;
        else if (base[kind]) data[f.k] = false;
        else delete data[f.k];
        break;
      case 'number':
        set(data, f.k, el!.value ? Number(el!.value) : undefined);
        break;
      case 'lines':
        set(data, f.k, split(el!.value, f.semicolon ? /[\n;；]/ : /\n/));
        break;
      case 'comma':
        set(data, f.k, split(el!.value, /[,，]/));
        break;
      case 'rows':
        set(data, f.k, rowsOf($(`[data-list="${f.k}"]`, form())).filter((r) => f.cols!.every((c) => r[c.k])));
        break;
      case 'authors': {
        // 署名与发表时一致：已有的中文名或英文名原样保留，新选的成员按标题的语言取名
        const chinese = /[一-鿿]/.test(value('title'));
        data.authors = rowsOf($('[data-list=authors]', form()))
          .map((r) => {
            const m = store.member.find((x) => x.data.memberId === r.memberId)?.data;
            const own = m && (r.name === m.name || nameKey(r.name) === nameKey(m.enName));
            return {
              memberId: m?.memberId,
              name: !m || own ? r.name : chinese ? m.name : m.enName,
              role: r.role || undefined,
              isEqual: r.isEqual || undefined,
              isCorresponding: r.isCorresponding || undefined,
            };
          })
          .filter((a) => a.name);
        break;
      }
      case 'people': {
        // 已有名单保持原顺序，新勾选的排在后面
        const picked = $$<HTMLInputElement>('[data-person]:checked', form()).map((c) => c.value);
        const before: string[] = get(base[kind]?.data ?? {}, f.k) ?? [];
        set(data, f.k, [...before.filter((x) => picked.includes(x)), ...picked.filter((x) => !before.includes(x))]);
        break;
      }
      case 'photo':
        set(data, f.k, $(`[data-photo="${f.k}"]`, form()).dataset.value);
        break;
      case 'photos': {
        const box = $(`[data-photos="${f.k}"]`, form());
        const list = $$('[data-row]', box).map((r) => ({
          src: r.dataset.src!,
          caption: $<HTMLInputElement>('[data-c=caption]', r).value.trim() || value('title'),
        }));
        set(data, f.k, list);
        if (list.length) data.cover = box.dataset.cover;
        break;
      }
      default:
        set(data, f.k, el!.value.trim());
    }
  }
  if (data.date) data.year = Number(String(data.date).slice(0, 4));
  if (data.order === 99) delete data.order; // 99 是默认值，不必写进文件
  if (kind === 'output') {
    if (!isPaper(category)) delete data.bibtex;
    else if (bibRaw) data.bibtex = bibRaw;
  }

  const sorted: Data = {};
  for (const k of [...ORDER[kind], ...Object.keys(data)]) if (k in data) sorted[k] = data[k];
  const hasBody = fields().some((f) => f.type === 'body');
  return { data: sorted, body: hasBody ? value('body') : (base[kind]?.body ?? '') };
}

function check(data: Data): string[] {
  const errs: string[] = [];
  const missing = fields()
    .filter((f) => f.required && !offstage(f, data.category) && !f.optionalFor?.includes(data.category))
    .filter((f) => {
      const v = get(data, f.k);
      return v === undefined || v === '' || (Array.isArray(v) && !v.length);
    })
    .map((f) => (f.type === 'authors' ? '作者' : f.label));
  if (missing.length) errs.push(`还没有填写：${missing.join('、')}`);

  const key = ID_FIELD[kind];
  const id = data[key];
  if (id && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) errs.push('ID 只能使用小写字母、数字和连字符');
  else if (id && store[kind].some((e) => e.data[key] === id && e.file !== base[kind]?.file))
    errs.push(`ID “${id}” 已被使用，请换一个，或先从右上角载入该条目再修改`);
  if (data.date && !/^\d{4}(-\d{2}){0,2}$/.test(data.date)) errs.push('日期请写成 2026-04-12、2026-04 或 2026');
  for (const [k, label] of [['scholar', 'Google Scholar'], ['website', '个人网站']])
    if (data.links?.[k] && !/^https?:\/\/\S+\.\S+$/.test(data.links[k])) errs.push(`${label} 请填写以 https:// 开头的完整网址`);
  if (/[@\s]/.test((data.links?.github ?? '').replace(/^@/, ''))) errs.push('GitHub 请填写用户名或完整网址，不要填邮箱');
  if (data.links?.orcid && !/^(https?:\/\/orcid\.org\/)?(\d{4}-){3}\d{3}[\dX]$/.test(data.links.orcid)) errs.push('ORCID 应为 16 位编号，例如 0000-0002-1825-0097');
  if (data.videoBvid && !/^BV[0-9A-Za-z]{10}$/.test(data.videoBvid)) errs.push('BV 号格式不对，应为 BV 开头的 12 位字符');
  return errs;
}

/** 只提醒、不拦截：同名成员多半是本人已有条目却选了“新建”，直接导出会多出一个重复的人 */
const remind = (data: Data): string[] =>
  kind === 'member' && !base.member && data.name && store.member.some((e) => e.data.name === data.name)
    ? [`“${data.name}”已有成员条目，请从右上角载入后再改，否则会多出一个重复的条目`]
    : [];

function result() {
  const { data, body } = collect();
  const file = base[kind]?.file ?? (data[ID_FIELD[kind]] || 'new');
  const text = JSON.stringify(data);
  return {
    md: toMarkdown(data, body),
    path: `${FOLDER[kind]}/${file}.md`,
    used: [...images[kind]].filter(([path]) => text.includes(path)),
    errors: check(data),
    hints: remind(data),
  };
}

function render() {
  const r = result();
  $('[data-file]').textContent = r.path;
  $('[data-code]').textContent = r.md;
  $('[data-state]').textContent = base[kind] ? '修改已有条目' : '新建条目';
  $('[data-errors]').replaceChildren(...[...r.hints, ...r.errors].map((e) => Object.assign(document.createElement('li'), { textContent: e })));
  for (const el of $$('[data-only]', form())) el.hidden = (el.dataset.only === 'paper') !== isPaper(value('category'));
}

// ---------- 数据 → 表单 ----------
function fill(entry: Entry | null) {
  base[kind] = entry;
  images[kind].clear();
  const d = entry?.data ?? {};
  form().reset();
  if (kind === 'output') {
    bibRaw = d.bibtex ?? '';
    $<HTMLTextAreaElement>('#bib').value = bibRaw;
  }
  for (const f of fields()) {
    const v = get(d, f.k);
    const el = control(f.k);
    switch (f.type) {
      case 'check':
        el!.checked = Boolean(v);
        break;
      case 'lines':
        el!.value = (v ?? []).join('\n');
        break;
      case 'comma':
        el!.value = (v ?? []).join('，');
        break;
      case 'rows':
      case 'authors': {
        const list = $(`[data-list="${f.k}"]`, form());
        $('[data-rows]', list).replaceChildren();
        for (const row of v ?? []) addRow(list, row);
        break;
      }
      case 'people':
        for (const c of $$<HTMLInputElement>('[data-person]', form())) c.checked = (v ?? []).includes(c.value);
        break;
      case 'photo':
        showPhoto($(`[data-photo="${f.k}"]`, form()), v);
        break;
      case 'photos': {
        const box = $(`[data-photos="${f.k}"]`, form());
        $('[data-rows]', box).replaceChildren();
        for (const p of v ?? []) addPhoto(box, p);
        markCover(box, d.cover);
        break;
      }
      case 'body':
        el!.value = entry?.body ?? '';
        break;
      case 'select':
        el!.value = v ?? f.options![0][0];
        break;
      default:
        el!.value = v ?? '';
    }
  }
  if (!entry && kind === 'member') control('enrollmentYear')!.value = String(new Date().getFullYear());
  render();
}

function switchTo(k: Kind) {
  kind = k;
  for (const t of $$('[role=tab]')) t.setAttribute('aria-selected', String(t.dataset.kind === k));
  for (const f of $$('[data-form]')) f.hidden = f.dataset.form !== k;
  const pick = $<HTMLSelectElement>('[data-load]');
  pick.replaceChildren(new Option('新建', ''), ...store[k].map((e) => new Option(e.data.name ?? e.data.title, e.file)));
  pick.value = base[k]?.file ?? '';
  render();
}

// ---------- 交互 ----------
const SUBTYPE: Record<string, string> = { paper: '期刊论文', teaching: '教改论文', patent: '国家发明专利', software: '计算机软件著作权' };

root.addEventListener('input', (e) => {
  const t = e.target as HTMLElement;
  if (t.matches('[data-load], #bib, input[type=file]')) return;
  const author = t.closest('[data-list=authors] [data-row]');
  if (author && t.matches('[data-c=memberId]')) syncAuthor(author);
  if (kind === 'output' && t.matches('[data-k=category]')) {
    const sub = control('subType')!;
    if (!sub.value || Object.values(SUBTYPE).includes(sub.value)) sub.value = SUBTYPE[(t as HTMLSelectElement).value];
  }
  render();
});

root.addEventListener('change', async (e) => {
  const t = e.target as HTMLInputElement;
  if (t.matches('[data-load]')) return fill(store[kind].find((x) => x.file === t.value) ?? null);
  if (t.type !== 'file' || !t.files?.length) return;
  const id = value(ID_FIELD[kind]) || 'new';
  const one = t.closest<HTMLElement>('[data-photo]');
  const many = t.closest<HTMLElement>('[data-photos]');
  try {
    if (one) {
      const path = `/media/${one.dataset.folder}/${id}.jpg`;
      keep(path, await shrink(t.files[0], one.dataset.folder === 'avatars'));
      showPhoto(one, path);
    } else if (many) {
      for (const file of t.files) {
        const taken = new Set($$('[data-row]', many).map((r) => r.dataset.src));
        let n = 1;
        while (taken.has(`/media/${many.dataset.folder}/${id}-${n}.jpg`)) n++;
        const path = `/media/${many.dataset.folder}/${id}-${n}.jpg`;
        keep(path, await shrink(file, false));
        addPhoto(many, { src: path });
      }
      markCover(many);
    }
  } catch {
    notify('这张图片无法读取，请换成 JPG 或 PNG');
  }
  t.value = '';
  render();
});

root.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const tab = t.closest<HTMLElement>('[role=tab]');
  if (tab) return switchTo(tab.dataset.kind as Kind);
  const list = t.closest<HTMLElement>('[data-list]');
  const row = t.closest<HTMLElement>('[data-row]');
  const photos = t.closest<HTMLElement>('[data-photos]');
  if (t.matches('button[data-cover]') && row && photos) markCover(photos, row.dataset.src);
  else if (t.closest('[data-add]') && list) $('select, input', addRow(list)).focus();
  else if (t.closest('[data-remove]') && row) row.remove();
  else if (t.closest('[data-up]') && row) row.previousElementSibling?.before(row);
  else if (t.closest('[data-down]') && row) row.nextElementSibling?.after(row);
  else if (t.closest('[data-clear]')) showPhoto(t.closest<HTMLElement>('[data-photo]')!);
  else return;
  if (list) renumber(list);
  if (photos) markCover(photos);
  render();
});

$('[data-bib]').addEventListener('click', () => {
  const [e] = parseBibtex($<HTMLTextAreaElement>('#bib').value);
  if (!e?.fields.title) return notify('没有识别到 BibTeX 条目');
  bibRaw = e.raw;
  const put = (k: string, v?: string) => {
    if (v) control(k)!.value = v;
  };
  const year = e.fields.year?.match(/\d{4}/)?.[0] ?? String(new Date().getFullYear());
  put('category', 'paper');
  put('subType', isConference(e) ? '会议论文' : '期刊论文');
  // 已填了中文标题时，把 BibTeX 里的题名放到英文标题
  if (!value('title')) put('title', e.fields.title);
  else if (value('title') !== e.fields.title) put('enTitle', e.fields.title);
  put('venue', venueOf(e));
  put('doi', e.fields.doi?.replace(/^https?:\/\/(dx\.)?doi\.org\//, ''));
  put('abstract', e.fields.abstract);
  if (!/doi\.org/.test(e.fields.url ?? '')) put('pdfUrl', e.fields.url);
  if (!value('date')) put('date', year);
  if (!value('outputId')) put('outputId', `paper-${year}-${slug(e.key)}`);

  const list = $('[data-list=authors]', form());
  $('[data-rows]', list).replaceChildren();
  let matched = 0;
  splitAuthors(e.fields.author ?? '').forEach((name, i) => {
    const m = store.member.find((x) => nameKey(x.data.enName) === nameKey(name));
    if (m) matched++;
    addRow(list, { memberId: m?.data.memberId, name, role: i === 0 ? '第一作者' : '' });
  });
  render();
  notify(`已填入，匹配到 ${matched} 位组内作者。请补充${e.fields.abstract ? '' : '摘要、'}日期与通讯作者`);
});

function save(blob: Blob, name: string) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const ok = (errors: string[]) => {
  if (errors.length) notify(errors[0]);
  return !errors.length;
};

$('[data-pack]').addEventListener('click', () => {
  const r = result();
  if (!ok(r.errors)) return;
  const files = [
    { path: r.path, data: new TextEncoder().encode(r.md) as Bytes },
    ...r.used.map(([path, img]) => ({ path: `public${path}`, data: img.bytes })),
  ];
  save(zip(files), `${r.path.split('/').pop()!.replace('.md', '')}.zip`);
  notify(`已打包 ${files.length} 个文件`);
});

$('[data-copymd]').addEventListener('click', async () => {
  await copy(result().md);
  notify('已复制数据文件内容');
});

$('[data-github]').addEventListener('click', async () => {
  const r = result();
  if (!ok(r.errors)) return;
  const { repoUrl, branch } = store.repo;
  const tail = r.used.length ? '，图片请另行上传' : '';
  const open = (url: string) => window.open(url, '_blank', 'noreferrer');
  if (base[kind]) {
    // GitHub 的编辑页无法预填内容，先复制再跳转
    await copy(r.md);
    notify(`内容已复制，在打开的页面中全选并粘贴${tail}`);
    open(`${repoUrl}/edit/${branch}/${r.path}`);
    return;
  }
  const cut = r.path.lastIndexOf('/');
  const url = `${repoUrl}/new/${branch}/${r.path.slice(0, cut)}?filename=${encodeURIComponent(r.path.slice(cut + 1))}`;
  const full = `${url}&value=${encodeURIComponent(r.md)}`;
  if (full.length < 7500) open(full);
  else {
    // 地址过长会被 GitHub 拒绝，改为复制后粘贴
    await copy(r.md);
    notify(`内容较长，已复制，请在打开的页面中粘贴${tail}`);
    open(url);
  }
});

// ---------- 启动：?member=xxx 或 ?type=output&id=xxx ----------
const params = new URLSearchParams(location.search);
for (const k of ['activity', 'output', 'member'] as const) {
  kind = k;
  fill(null);
}
const want = params.get('type') ?? params.get('tab');
switchTo(want && want in FORMS ? (want as Kind) : 'member');
const id = params.get('id') ?? params.get('member');
const hit = id ? store[kind].find((e) => e.file === id || e.data[ID_FIELD[kind]] === id) : undefined;
if (hit) {
  fill(hit);
  $<HTMLSelectElement>('[data-load]').value = hit.file;
}
