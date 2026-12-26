// Writes a real .xlsx file with no extra packages: some XML files inside a zip.
import { crc32, deflateRawSync } from './zlib.js';

const xml = (v) => String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const colName = (i) => (i < 26 ? '' : colName(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
const HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** Collects the styles in use. A style is {bold, italic, size, color, fill, align, wrap, line, format}. */
function styleBook() {
  const fonts = ['<font><sz val="11"/><color rgb="FF1A1712"/><name val="Calibri"/><family val="2"/></font>'];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  const formats = [];
  const cells = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const known = new Map();
  const add = (list, item) => { const i = list.indexOf(item); return i >= 0 ? i : list.push(item) - 1; };
  return {
    id(s) {
      if (!s) return 0;
      const key = JSON.stringify(s);
      if (known.has(key)) return known.get(key);
      const font = add(fonts, `<font>${s.bold ? '<b/>' : ''}${s.italic ? '<i/>' : ''}<sz val="${s.size ?? 11}"/><color rgb="FF${s.color ?? '1A1712'}"/><name val="Calibri"/><family val="2"/></font>`);
      const fill = s.fill ? add(fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
      const border = s.line ? add(borders, `<border><left/><right/><top/><bottom style="thin"><color rgb="FF${s.line}"/></bottom><diagonal/></border>`) : 0;
      const format = s.format ? 164 + add(formats, s.format) : 0;
      const align = `<alignment horizontal="${s.align ?? 'general'}" vertical="${s.top ? 'top' : 'center'}"${s.wrap ? ' wrapText="1"' : ''}${s.indent ? ` indent="${s.indent}"` : ''}/>`;
      const id = cells.push(`<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${align}</xf>`) - 1;
      known.set(key, id);
      return id;
    },
    toXml: () => `${HEADER}<styleSheet xmlns="${MAIN}">${formats.length ? `<numFmts count="${formats.length}">${formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xml(f)}"/>`).join('')}</numFmts>` : ''}<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${cells.length}">${cells.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  };
}

/**
 * `sheets` = [{name, widths, rows, merges, freeze, filter, landscape, repeat}]
 * A row is {height, cells}. A cell is null or {v: text or number, f: formula, s: style}.
 */
export function buildXlsx(sheets, { title = '' } = {}) {
  const styles = styleBook();
  const cell = (c, ref) => {
    if (!c) return '';
    const s = styles.id(c.s);
    if (c.f) return `<c r="${ref}" s="${s}"><f>${xml(c.f)}</f><v>${xml(c.v)}</v></c>`;
    if (typeof c.v === 'number') return `<c r="${ref}" s="${s}"><v>${c.v}</v></c>`;
    if (c.v === undefined || c.v === null || c.v === '') return `<c r="${ref}" s="${s}"/>`;
    return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(c.v)}</t></is></c>`;
  };
  const sheetXml = (sh, index) => {
    const rows = sh.rows.map((r, i) => `<row r="${i + 1}"${r.height ? ` ht="${r.height}" customHeight="1"` : ''}>${r.cells.map((c, j) => cell(c, `${colName(j)}${i + 1}`)).join('')}</row>`).join('');
    const pane = sh.freeze ? `<pane ySplit="${sh.freeze}" topLeftCell="A${sh.freeze + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${sh.freeze + 1}" sqref="A${sh.freeze + 1}"/>` : '';
    return `${HEADER}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0"${index ? '' : ' tabSelected="1"'} workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18" customHeight="1"/><cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${sh.filter ? `<autoFilter ref="${sh.filter}"/>` : ''}${sh.merges?.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${sh.landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;CPage &amp;P of &amp;N</oddFooter></headerFooter><ignoredErrors><ignoredError sqref="A1:Z2000" twoDigitTextYear="1" numberStoredAsText="1"/></ignoredErrors></worksheet>`;
  };
  const pages = sheets.map(sheetXml);
  const names = [
    ...sheets.flatMap((sh, i) => (sh.filter ? [`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(sh.name)}'!${sh.filter.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>`] : [])),
    ...sheets.flatMap((sh, i) => (sh.freeze ? [`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${xml(sh.name)}'!$1:$${sh.freeze}</definedName>`] : [])),
  ].join('');
  return zip([
    ['[Content_Types].xml', `${HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${pages.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ['docProps/core.xml', `${HEADER}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(title)}</dc:title></cp:coreProperties>`],
    ['xl/workbook.xml', `${HEADER}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map((sh, i) => `<sheet name="${xml(sh.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${names ? `<definedNames>${names}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', styles.toXml()],
    ...pages.map((p, i) => [`xl/worksheets/sheet${i + 1}.xml`, p]),
  ]);
}

function zip(files) {
  const encode = (text) => new TextEncoder().encode(text);
  const join = (list) => {
    const out = new Uint8Array(list.reduce((n, x) => n + x.length, 0));
    let at = 0;
    for (const x of list) { out.set(x, at); at += x.length; }
    return out;
  };
  /** A record of small numbers, each [bytes, value], lowest byte first. */
  const record = (...fields) => Uint8Array.from(fields.flatMap(([size, value]) => Array.from({ length: size }, (_, i) => Math.floor(value / 256 ** i) % 256)));
  const parts = [];
  const index = [];
  let at = 0;
  for (const [name, text] of files) {
    const raw = encode(text);
    const data = deflateRawSync(raw);
    const nameBytes = encode(name);
    // Version needed, names are UTF-8, deflate, then the date: 1 January 1980, as it is not used.
    const common = record([2, 20], [2, 0x0800], [2, 8], [2, 0], [2, 0x21], [4, crc32(raw)], [4, data.length], [4, raw.length], [2, nameBytes.length], [2, 0]);
    parts.push(encode('PK\x03\x04'), common, nameBytes, data);
    index.push(encode('PK\x01\x02\x14\x00'), common, record([2, 0], [2, 0], [2, 0], [4, 0], [4, at]), nameBytes);
    at += 4 + common.length + nameBytes.length + data.length;
  }
  const dir = join(index);
  return join([...parts, dir, encode('PK\x05\x06'), record([2, 0], [2, 0], [2, files.length], [2, files.length], [4, dir.length], [4, at], [2, 0])]);
}
