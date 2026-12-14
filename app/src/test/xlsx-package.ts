import { strFromU8, unzipSync } from 'fflate';

/* Reads back what src/lib/xlsx writes: the parts of the zip as text, parsed
   with the browser's own XML parser, as a spreadsheet program would. */

export type XlsxPackage = {
  /** Every part's path and text, in the zip's order. */
  parts: Map<string, string>;
  /** A part parsed as XML; fails the test when the part is missing. */
  xml: (path: string) => Document;
};

export function readXlsx(bytes: Uint8Array): XlsxPackage {
  const parts = new Map<string, string>();
  for (const [path, data] of Object.entries(unzipSync(bytes))) {
    parts.set(path, strFromU8(data));
  }
  return {
    parts,
    xml: (path) => {
      const text = parts.get(path);
      if (text === undefined) throw new Error(`no part ${path}`);
      return parseXml(text);
    },
  };
}

export function parseXml(text: string): Document {
  return new DOMParser().parseFromString(text, 'application/xml');
}

/** Whether the parser refused the text. */
export function isMalformed(doc: Document): boolean {
  return doc.getElementsByTagName('parsererror').length > 0;
}

/** The elements of a qualified name (`c:barChart`, `row`), in document order. */
export function all(node: Document | Element, name: string): Element[] {
  return [...node.getElementsByTagName(name)];
}

export function one(node: Document | Element, name: string): Element {
  const found = all(node, name);
  if (found.length !== 1) {
    throw new Error(`expected one <${name}>, found ${found.length}`);
  }
  return found[0] as Element;
}

/** The qualified names of an element's children, in order. */
export function childNames(element: Element): string[] {
  return [...element.children].map((child) => child.tagName);
}

/** The `val` attribute of the one element of that name. */
export function val(node: Document | Element, name: string): string | null {
  return one(node, name).getAttribute('val');
}

export type Rel = { id: string; type: string; target: string; path: string };

/**
 * A relationships part's entries, each target resolved to a part path: a
 * relative target is read from the folder of the part the rels belong to
 * (`xl/worksheets/_rels/sheet1.xml.rels` → `xl/worksheets/`).
 */
export function rels(pkg: XlsxPackage, relsPath: string): Rel[] {
  const base = relsPath.replace(/_rels\/[^/]*\.rels$/, '');
  return all(pkg.xml(relsPath), 'Relationship').map((rel) => {
    const target = rel.getAttribute('Target') ?? '';
    return {
      id: rel.getAttribute('Id') ?? '',
      type: rel.getAttribute('Type') ?? '',
      target,
      path: target.startsWith('/')
        ? target.slice(1)
        : resolvePath(base, target),
    };
  });
}

function resolvePath(base: string, target: string): string {
  const segments = base.split('/').filter(Boolean);
  for (const segment of target.split('/')) {
    if (segment === '..') segments.pop();
    else if (segment !== '.') segments.push(segment);
  }
  return segments.join('/');
}

/** A worksheet cell's `<c>` element by its reference, or null. */
export function cell(sheet: Document, ref: string): Element | null {
  return all(sheet, 'c').find((c) => c.getAttribute('r') === ref) ?? null;
}

/** The shared string table, as texts. */
export function sharedStrings(pkg: XlsxPackage): string[] {
  return all(pkg.xml('xl/sharedStrings.xml'), 'si').map(
    (si) => one(si, 't').textContent ?? '',
  );
}

/** What a cell shows: its shared text, or its `<v>` as written. */
export function cellValue(pkg: XlsxPackage, c: Element): string {
  const v = one(c, 'v').textContent ?? '';
  if (c.getAttribute('t') !== 's') return v;
  return sharedStrings(pkg)[Number(v)] ?? '';
}
