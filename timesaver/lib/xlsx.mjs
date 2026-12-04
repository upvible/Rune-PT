// 엑셀(.xlsx) 읽기. 외부 도구 없이 브라우저(와 Node)의 압축 해제 기능만 쓴다. 값만 읽고 서식은 무시한다.
const dec = new TextDecoder();

async function inflateRaw(u8) {
  const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export async function unzip(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf), v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let e = u8.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('엑셀 파일이 아니에요');
  const n = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true); const ents = {};
  for (let i = 0; i < n; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('엑셀 파일이 깨졌어요');
    const nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true);
    ents[dec.decode(u8.subarray(p + 46, p + 46 + nl))] = { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), lho: v.getUint32(p + 42, true) };
    p += 46 + nl + el + cl;
  }
  return {
    names: Object.keys(ents),
    async text(name) {
      const f = ents[name]; if (!f) return null;
      const s = f.lho + 30 + v.getUint16(f.lho + 26, true) + v.getUint16(f.lho + 28, true), raw = u8.subarray(s, s + f.size);
      if (f.method === 0) return dec.decode(raw);
      if (f.method === 8) return dec.decode(await inflateRaw(raw));
      throw new Error('지원하지 않는 압축 방식이에요');
    },
  };
}

const unesc = s => s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (m, c) => {
  if (c[0] === '#') return String.fromCodePoint(c[1].toLowerCase() === 'x' ? parseInt(c.slice(2), 16) : +c.slice(1));
  return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[c.toLowerCase()];
});
const attrs = s => { const o = {}; s.replace(/([\w:]+)="([^"]*)"/g, (m, k, v) => { o[k] = unesc(v); return m; }); return o; };
const colIdx = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const textOf = x => [...x.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m => unesc(m[1])).join('');

export async function readXlsx(buf) {
  const z = await unzip(buf);
  const wbx = await z.text('xl/workbook.xml'); if (!wbx) throw new Error('엑셀 파일이 아니에요');
  const rels = {}; ((await z.text('xl/_rels/workbook.xml.rels')) || '').replace(/<Relationship\b([^>]*)\/?>/g, (m, a) => { const o = attrs(a); rels[o.Id] = o.Target; return m; });
  const sst = ((await z.text('xl/sharedStrings.xml')) || '').match(/<si\b[\s\S]*?<\/si>|<si\b[^>]*\/>/g) || [];
  const strings = sst.map(textOf);
  const sheets = [];
  for (const m of wbx.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const a = attrs(m[1]), t = rels[a['r:id']]; if (!t) continue;
    const path = t.startsWith('/') ? t.slice(1) : 'xl/' + t, xml = await z.text(path); if (xml == null) continue;
    const rows = [];
    for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const ri = (+attrs(rm[1]).r || rows.length + 1) - 1, row = []; rows[ri] = row;
      for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ca = attrs(cm[1]), body = cm[2] || '', v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        let val = '';
        if (ca.t === 'inlineStr') val = textOf(body);
        else if (v != null) val = ca.t === 's' ? (strings[+v] ?? '') : ca.t === 'str' || ca.t === 'e' ? unesc(v) : ca.t === 'b' ? (v === '1') : (isNaN(+v) ? unesc(v) : +v);
        row[ca.r ? colIdx(ca.r) : row.length] = val;
      }
    }
    for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    sheets.push({ name: a.name || '', rows });
  }
  return { sheets };
}
