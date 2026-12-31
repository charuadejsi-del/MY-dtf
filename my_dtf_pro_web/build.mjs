// يبني dist/: ملفات بأسماء مرتبطة بمحتواها، وصفحة ساكنة تظهر قبل تحميل البرنامج
import { build } from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const S = 'src/', D = 'dist/', read = (f) => fs.readFileSync(f, 'utf8'), hash = (b) => crypto.createHash('sha256').update(b).digest('hex').slice(0, 10);
fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(D + 'a', { recursive: true }); fs.cpSync('public', D, { recursive: true });
const urls = {};
for (const dir of ['img', 'fonts']) for (const f of fs.readdirSync('assets/' + dir)) { const b = fs.readFileSync(`assets/${dir}/${f}`), e = path.extname(f), n = `a/${path.basename(f, e)}.${hash(b)}${e}`; fs.writeFileSync(D + n, b); urls[dir === 'img' ? f : 'fonts/' + f] = '/' + n; }
const mh = hash(Buffer.concat(fs.readdirSync('assets/mesh').sort().map((f) => fs.readFileSync('assets/mesh/' + f)))); fs.mkdirSync(D + 'a/mesh'); for (const f of fs.readdirSync('assets/mesh')) fs.copyFileSync('assets/mesh/' + f, `${D}a/mesh/${f.replace('.json', '')}.${mh}.json`);
urls['mesh/'] = '/a/mesh/'; urls['mesh-suffix'] = `.${mh}.json`;
const link = (t) => t.replace(/asset:([\w./-]+)/g, (m, k) => { if (!urls[k]) throw Error('ملف ناقص: ' + k); return urls[k]; });
const css = (await build({ stdin: { contents: link(read(S + 'fonts.css') + read(S + 'styles.css')), loader: 'css' }, minify: true, write: false, target: ['chrome109', 'safari16'] })).outputFiles[0].text, cn = `/a/site.${hash(css)}.css`; fs.writeFileSync(D + cn, css);
const js = link((await build({ entryPoints: [S + 'main.js'], bundle: true, minify: true, write: false, format: 'esm', charset: 'utf8', target: ['chrome109', 'safari16'] })).outputFiles[0].text), jn = `/a/site.${hash(js)}.js`; fs.writeFileSync(D + jn, js);
const page = link(read(S + 'page.html')), still = fs.existsSync(S + 'static.html') ? link(read(S + 'static.html')) : '';
fs.writeFileSync(D + 'index.html', link(read(S + 'index.html')).replace('@CSS@', cn).replace('@JS@', () => jn).replace('@STATIC@', () => still).replace('@PAGE@', () => page));
console.log('dist', (fs.statSync(D + 'index.html').size / 1024 | 0) + ' KB html،', (js.length / 1024 | 0) + ' KB js،', (css.length / 1024 | 0) + ' KB css');
