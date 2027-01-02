import { createContext, useContext } from "react";
import { Row, Data } from "../lib/farm";
export const Context = createContext<any>(null);
export function useFarm() {
  return useContext(Context) as {
    sheetDirty: { current: boolean };
    state: any;
    d: Data;
    raw: Data;
    c: Row;
    f: Row;
    setF: (f: Row) => void;
    go: (k: string, date?: string) => void;
    run: (
      b: any,
      quiet?: boolean,
      onFailure?: (reason: string) => void,
    ) => Promise<any>;
    download: (k: string, x?: any) => void;
    preview: (k: string, x?: any) => void;
    notify: (s: string) => void;
    modal: (s: string) => void;
    edit: boolean;
    admin: boolean;
    day: string;
    setDay: (s: string) => void;
    refresh: () => Promise<void>;
    page: string;
  };
}
export async function post(b: any) {
  const body = JSON.stringify(b);
  if (new Blob([body]).size > 4_000_000)
    throw Error(
      "Request exceeds 4 MB. Split the selection or reduce the file size.",
    );
  const res = await fetch("/api/farm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  if (!res.ok) throw Error(await res.json().catch(() => res.statusText));
  return res;
}
export function fileData(
  file: File,
): Promise<{ name: string; content: string }> {
  return new Promise((resolve, reject) => {
    if (file.size > 2500000) return reject(Error("File exceeds 2.5 MB"));
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () =>
      resolve({
        name: file.name,
        content: String(reader.result).split(",")[1],
      });
    reader.readAsDataURL(file);
  });
}
export function saveUrl(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}
