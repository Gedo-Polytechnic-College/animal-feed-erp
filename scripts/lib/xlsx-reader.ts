/**
 * Minimal, dependency-free .xlsx reader for first-sheet rows.
 *
 * The published `xlsx` npm package carries an unfixed high-severity
 * prototype-pollution/ReDoS advisory (GHSA-4r6h-8v6p-xvw6,
 * GHSA-5pgg-2g8v-p4x9). This file only ever reads our own trusted
 * `docs/UI_Terms_Afaan_Oromoo.xlsx`, so a tiny purpose-built reader avoids
 * carrying that dependency instead of trying to sandbox it.
 *
 * .xlsx is a zip (DEFLATE, no encryption) of XML parts. This reads the
 * central directory, inflates `xl/worksheets/sheet1.xml` (and
 * `xl/sharedStrings.xml` if present), and returns each row as an
 * array of cell strings.
 */
import { inflateRawSync } from "node:zlib";
import { readFileSync } from "node:fs";

interface ZipEntry {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  localHeaderOffset: number;
}

function readZipEntries(buf: Buffer): ZipEntry[] {
  const EOCD_SIG = 0x06054b50;
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error("Not a zip file (no EOCD record found)");

  const entryCount = buf.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buf.readUInt32LE(eocdOffset + 16);

  const entries: ZipEntry[] = [];
  let offset = centralDirOffset;
  const CENTRAL_SIG = 0x02014b50;
  for (let i = 0; i < entryCount; i++) {
    if (buf.readUInt32LE(offset) !== CENTRAL_SIG) {
      throw new Error(`Malformed central directory entry at offset ${offset}`);
    }
    const compressionMethod = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const nameLength = buf.readUInt16LE(offset + 28);
    const extraLength = buf.readUInt16LE(offset + 30);
    const commentLength = buf.readUInt16LE(offset + 32);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString("utf8", offset + 46, offset + 46 + nameLength);

    entries.push({ name, compressionMethod, compressedSize, localHeaderOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function readZipEntryData(buf: Buffer, entry: ZipEntry): Buffer {
  const LOCAL_SIG = 0x04034b50;
  if (buf.readUInt32LE(entry.localHeaderOffset) !== LOCAL_SIG) {
    throw new Error(`Malformed local header for ${entry.name}`);
  }
  const nameLength = buf.readUInt16LE(entry.localHeaderOffset + 26);
  const extraLength = buf.readUInt16LE(entry.localHeaderOffset + 28);
  const dataStart = entry.localHeaderOffset + 30 + nameLength + extraLength;
  const data = buf.subarray(dataStart, dataStart + entry.compressedSize);

  if (entry.compressionMethod === 0) return Buffer.from(data);
  if (entry.compressionMethod === 8) return inflateRawSync(data);
  throw new Error(`Unsupported zip compression method ${entry.compressionMethod} for ${entry.name}`);
}

function decodeXmlText(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, "&");
}

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const strings: string[] = [];
  const siRe = /<si>([\s\S]*?)<\/si>/g;
  let m: RegExpExecArray | null;
  while ((m = siRe.exec(xml))) {
    const text = Array.from(m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g))
      .map((tm) => decodeXmlText(tm[1]))
      .join("");
    strings.push(text);
  }
  return strings;
}

function columnLettersToIndex(letters: string): number {
  let index = 0;
  for (const ch of letters) {
    index = index * 26 + (ch.charCodeAt(0) - 64);
  }
  return index - 1; // 0-based
}

function parseSheetRows(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRe.exec(xml))) {
    const rowContent = rowMatch[1];
    const cells: string[] = [];
    const cellRe = /<c\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;

    while ((cellMatch = cellRe.exec(rowContent))) {
      const attrs = cellMatch[1];
      const inner = cellMatch[2] ?? "";
      const refMatch = attrs.match(/r="([A-Z]+)(\d+)"/);
      const typeMatch = attrs.match(/t="([^"]+)"/);
      const colIndex = refMatch ? columnLettersToIndex(refMatch[1]) : cells.length;

      let value = "";
      if (typeMatch?.[1] === "inlineStr") {
        const t = inner.match(/<t[^>]*>([\s\S]*?)<\/t>/);
        value = t ? decodeXmlText(t[1]) : "";
      } else if (typeMatch?.[1] === "s") {
        const v = inner.match(/<v>([\s\S]*?)<\/v>/);
        value = v ? sharedStrings[Number(v[1])] ?? "" : "";
      } else {
        const v = inner.match(/<v>([\s\S]*?)<\/v>/);
        value = v ? decodeXmlText(v[1]) : decodeXmlText(inner.replace(/<[^>]+>/g, ""));
      }

      while (cells.length < colIndex) cells.push("");
      cells[colIndex] = value;
    }
    rows.push(cells);
  }
  return rows;
}

/** Reads the first worksheet of an .xlsx file as rows of strings. */
export function readXlsxFirstSheet(filePath: string): string[][] {
  const buf = readFileSync(filePath);
  const entries = readZipEntries(buf);

  const sheetEntry = entries.find((e) => e.name === "xl/worksheets/sheet1.xml");
  if (!sheetEntry) throw new Error("xl/worksheets/sheet1.xml not found in workbook");
  const sheetXml = readZipEntryData(buf, sheetEntry).toString("utf8");

  const sharedStringsEntry = entries.find((e) => e.name === "xl/sharedStrings.xml");
  const sharedStringsXml = sharedStringsEntry
    ? readZipEntryData(buf, sharedStringsEntry).toString("utf8")
    : undefined;

  return parseSheetRows(sheetXml, parseSharedStrings(sharedStringsXml));
}
