import { inspectXlsx } from "./xlsx-safety";
export async function readSheet(bytes: ArrayBuffer) {
  await inspectXlsx(new Uint8Array(bytes));
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(bytes);
  const drawings = Object.keys(zip.files).some((p) =>
    p.startsWith("xl/drawings/"),
  );
  if (drawings) {
    // Remove drawing references only from the in-memory parsing copy.
    for (const p of Object.keys(zip.files).filter((p) =>
      /^xl\/worksheets\/(_rels\/)?sheet\d+\.xml(\.rels)?$/.test(p),
    )) {
      const xml = await zip.file(p)!.async("string");
      zip.file(
        p,
        xml
          .replace(/<Relationship\b[^>]*\/drawing"[^>]*\/>/g, "")
          .replace(/<drawing\b[^>]*\/>/g, ""),
      );
    }
    zip.remove("xl/drawings");
  }
  const Excel = (await import("exceljs")).default;
  const b = new Excel.Workbook();
  await b.xlsx.load(
    drawings ? await zip.generateAsync({ type: "arraybuffer" }) : bytes,
  );
  return { b, drawings };
}
