import { SaxesParser } from "saxes";
// Shared by the browser before ExcelJS and the server before attachment storage.
// Accept only a conservative subset of ordinary, unencrypted OOXML packages.
const limit = {
  entries: 512,
  member: 12 * 1024 * 1024,
  total: 24 * 1024 * 1024,
  cells: 200000,
  merges: 1000,
};
const bad = () =>
  new Error(
    "Unsupported or unsafe XLSX. Use a smaller, macro-free workbook without external links or embedded objects.",
  );
function requireSafe(condition: unknown): asserts condition {
  if (!condition) throw bad();
}
function address(s: string) {
  const m = /^([A-Z]{1,3})([1-9][0-9]{0,4})$/.exec(s);
  requireSafe(m);
  const col = [...m[1]].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0);
  requireSafe(col <= 256 && Number(m[2]) <= 20000);
  return [col, Number(m[2])];
}
async function expand(part: Uint8Array, method: number, size: number) {
  if (method === 0) {
    requireSafe(part.length === size);
    return part;
  }
  const reader = new Blob([part.slice()])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"))
    .getReader();
  const out = new Uint8Array(size);
  let offset = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (offset + value.length > size) {
      await reader.cancel();
      throw bad();
    }
    out.set(value, offset);
    offset += value.length;
  }
  requireSafe(offset === size);
  return out;
}
const crcTable = Array.from({ length: 256 }, (_, i) => {
  for (let j = 0; j < 8; j++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i;
});
function crc(bytes: Uint8Array) {
  let x = 0xffffffff;
  for (const b of bytes) x = crcTable[(x ^ b) & 255] ^ (x >>> 8);
  return (x ^ 0xffffffff) >>> 0;
}
export async function inspectXlsx(input: Uint8Array) {
  try {
    requireSafe(input.byteLength >= 22 && input.byteLength <= 2500000);
    const data = new DataView(input.buffer, input.byteOffset, input.byteLength);
    const u16 = (i: number) => data.getUint16(i, true),
      u32 = (i: number) => data.getUint32(i, true);
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const text = (i: number, n: number) =>
      decoder.decode(input.subarray(i, i + n));
    const end = input.length - 22,
      count = u16(end + 10),
      start = u32(end + 16);
    requireSafe(
      u32(end) === 0x06054b50 &&
        !u16(end + 20) &&
        !u32(end + 4) &&
        u16(end + 8) === count &&
        count <= limit.entries &&
        start + u32(end + 12) === end,
    );
    const names = new Set<string>(),
      ranges: Array<[number, number]> = [];
    let p = start,
      total = 0,
      cells = 0,
      merges = 0,
      mergedCells = 0,
      worksheets = 0,
      elements = 0;
    for (let n = 0; n < count; n++) {
      requireSafe(p + 46 <= end && u32(p) === 0x02014b50);
      const flags = u16(p + 8),
        method = u16(p + 10),
        packed = u32(p + 20),
        size = u32(p + 24),
        length = u16(p + 28),
        local = u32(p + 42);
      const name = text(p + 46, length);
      const lower = name.toLowerCase();
      requireSafe(
        length > 0 &&
          length <= 255 &&
          /^[a-zA-Z0-9_.\[\]\/-]+$/.test(name) &&
          !name.startsWith("/") &&
          !name.includes("..") &&
          !name.includes("//") &&
          !names.has(lower),
      );
      names.add(lower);
      requireSafe(
        !(flags & ~0x080e) && [0, 8].includes(method) && !u16(p + 34),
      );
      requireSafe(
        local + 30 <= start &&
          u32(local) === 0x04034b50 &&
          u16(local + 6) === flags &&
          u16(local + 8) === method &&
          u16(local + 26) === length &&
          text(local + 30, length) === name,
      );
      if (!(flags & 8))
        requireSafe(u32(local + 18) === packed && u32(local + 22) === size);
      const begin = local + 30 + length + u16(local + 28);
      requireSafe(
        begin + packed <= start &&
          size <= limit.member &&
          (total += size) <= limit.total &&
          size <= Math.max(65536, packed * 200),
      );
      ranges.push([local, begin + packed]);
      const checksum = u32(p + 16);
      p += 46 + length + u16(p + 30) + u16(p + 32);
      if (name.endsWith("/")) {
        requireSafe(!size);
        continue;
      }
      requireSafe(
        /\.(xml|rels|png|jpg|jpeg)$/i.test(name) &&
          !/(?:externallinks|embeddings|activex|macrosheets|vbaproject|oleobject|connections\.xml)/i.test(
            name,
          ),
      );
      const raw = await expand(
        input.subarray(begin, begin + packed),
        method,
        size,
      );
      requireSafe(crc(raw) === checksum);
      if (!/\.(xml|rels)$/i.test(name)) continue;
      if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
        requireSafe(++worksheets <= 64);
      const parser = new SaxesParser({ xmlns: true });
      let depth = 0,
        formula = false,
        expression = "";
      parser.on("doctype", () => {
        throw bad();
      });
      parser.on("opentag", (node) => {
        requireSafe(++depth <= 64 && ++elements <= 1500000);
        const attr = (key: string) => node.attributes[key]?.value || "";
        const tag = node.local.toLowerCase();
        if (tag === "relationship")
          requireSafe(
            !/external/i.test(attr("TargetMode")) &&
              !/^(?:[a-z]+:|\/\/|\\)/i.test(attr("Target")),
          );
        if (tag === "override" || tag === "default")
          requireSafe(!/macroenabled|vba|activex/i.test(attr("ContentType")));
        if (tag === "row")
          requireSafe(
            !attr("r") || (/^\d+$/.test(attr("r")) && +attr("r") <= 20000),
          );
        if (tag === "c") {
          requireSafe(++cells <= limit.cells);
          if (attr("r")) address(attr("r"));
        }
        if (tag === "col") requireSafe(+attr("max") <= 256);
        if (tag === "mergecell") {
          const parts = attr("ref").split(":");
          requireSafe(parts.length === 2 && ++merges <= limit.merges);
          const [x, y] = address(parts[0]),
            [a, b] = address(parts[1]);
          requireSafe(
            a >= x &&
              b >= y &&
              (mergedCells += (a - x + 1) * (b - y + 1)) <= 100000,
          );
        }
        if (tag === "f" || tag === "definedname") {
          formula = true;
          expression = "";
        }
      });
      const append = (s: string) => {
        if (formula) {
          expression += s;
          requireSafe(expression.length <= 8192);
        }
      };
      parser.on("text", append);
      parser.on("cdata", append);
      parser.on("closetag", (node) => {
        depth--;
        if (["f", "definedname"].includes(node.local.toLowerCase())) {
          requireSafe(
            !/\||(?:WEBSERVICE|HYPERLINK|RTD|DDE|CALL|REGISTER\.ID|IMAGE)\s*\(|\[[^\]]+\][^!]*!/i.test(
              expression,
            ),
          );
          formula = false;
        }
      });
      parser.write(decoder.decode(raw)).close();
    }
    ranges.sort((a, b) => a[0] - b[0]);
    requireSafe(
      ranges[0]?.[0] === 0 &&
        ranges.every(([a], i) => !i || a >= ranges[i - 1][1]),
    );
    requireSafe(
      p === end &&
        names.has("[content_types].xml") &&
        names.has("xl/workbook.xml") &&
        names.has("_rels/.rels") &&
        worksheets > 0,
    );
    return { worksheets, cells, expandedBytes: total };
  } catch {
    throw bad();
  }
}
