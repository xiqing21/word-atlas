import type { BookChapter, ReaderBook } from "./storage";

interface ZipEntry {
  name: string;
  compression: number;
  compressedSize: number;
  localHeaderOffset: number;
}

function findEndOfCentralDirectory(view: DataView): number {
  const minOffset = Math.max(0, view.byteLength - 65557);
  for (let i = view.byteLength - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      return i;
    }
  }
  return -1;
}

function readZipEntries(buffer: ArrayBuffer): Map<string, ZipEntry> {
  const view = new DataView(buffer);
  const decoder = new TextDecoder("utf-8");
  const eocd = findEndOfCentralDirectory(view);
  if (eocd < 0) throw new Error("不是有效的 EPUB/ZIP 文件");

  const entryCount = view.getUint16(eocd + 10, true);
  const centralDirOffset = view.getUint32(eocd + 16, true);
  const map = new Map<string, ZipEntry>();

  let offset = centralDirOffset;
  for (let i = 0; i < entryCount; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const compression = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    const nameBytes = new Uint8Array(buffer, offset + 46, nameLen);
    const name = decoder.decode(nameBytes);
    map.set(name, { name, compression, compressedSize, localHeaderOffset });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return map;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("当前浏览器不支持原生解压 EPUB，请改用 TXT 或粘贴文本。");
  }
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

async function extractEntryText(buffer: ArrayBuffer, entry: ZipEntry): Promise<string> {
  const view = new DataView(buffer);
  const lh = entry.localHeaderOffset;
  if (view.getUint32(lh, true) !== 0x04034b50) {
    throw new Error(`EPUB 文件损坏：${entry.name}`);
  }
  const nameLen = view.getUint16(lh + 26, true);
  const extraLen = view.getUint16(lh + 28, true);
  const start = lh + 30 + nameLen + extraLen;
  const raw = new Uint8Array(buffer, start, entry.compressedSize);
  let bytes: Uint8Array;
  if (entry.compression === 0) {
    bytes = raw;
  } else if (entry.compression === 8) {
    bytes = await inflateRaw(raw);
  } else {
    throw new Error(`不支持的 EPUB 压缩方式 (${entry.compression})`);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

function resolveRelativePath(baseDir: string, href: string): string {
  const clean = decodeURIComponent(href.split("#")[0]);
  if (!baseDir) return clean.replace(/^\/+/, "");
  const parts = `${baseDir}/${clean}`.split("/");
  const out: string[] = [];
  for (const p of parts) {
    if (!p || p === ".") continue;
    if (p === "..") out.pop();
    else out.push(p);
  }
  return out.join("/");
}

function extractParagraphsFromHtml(html: string): { title?: string; paragraphs: string[] } {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, nav").forEach((el) => el.remove());
  const heading = doc.querySelector("h1, h2, h3, title")?.textContent?.trim();
  const blocks = Array.from(doc.querySelectorAll("p, h1, h2, h3, h4, li, blockquote"));
  const paragraphs: string[] = [];
  for (const el of blocks) {
    const text = (el.textContent || "").replace(/\s+/g, " ").trim();
    if (text.length >= 2) paragraphs.push(text);
  }
  if (!paragraphs.length) {
    const fallback = (doc.body?.textContent || "")
      .split(/\n{2,}/)
      .map((s) => s.replace(/\s+/g, " ").trim())
      .filter((s) => s.length >= 2);
    paragraphs.push(...fallback);
  }
  return { title: heading || undefined, paragraphs };
}

export async function parseEpubFile(file: File): Promise<ReaderBook> {
  const buffer = await file.arrayBuffer();
  const entries = readZipEntries(buffer);

  const containerEntry = entries.get("META-INF/container.xml");
  if (!containerEntry) throw new Error("未找到 EPUB container.xml");
  const containerXml = await extractEntryText(buffer, containerEntry);
  const containerDoc = new DOMParser().parseFromString(containerXml, "application/xml");
  const opfPath = containerDoc.querySelector("rootfile")?.getAttribute("full-path");
  if (!opfPath) throw new Error("未找到 EPUB OPF 清单路径");

  const opfEntry = entries.get(opfPath);
  if (!opfEntry) throw new Error(`未找到 OPF 文件：${opfPath}`);
  const opfXml = await extractEntryText(buffer, opfEntry);
  const opfDoc = new DOMParser().parseFromString(opfXml, "application/xml");
  const opfDir = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/")) : "";

  const bookTitle =
    opfDoc.querySelector("metadata title, dc\\:title, title")?.textContent?.trim() ||
    file.name.replace(/\.epub$/i, "");
  const author = opfDoc.querySelector("metadata creator, dc\\:creator, creator")?.textContent?.trim() || undefined;

  const manifest = new Map<string, string>();
  opfDoc.querySelectorAll("manifest item").forEach((item) => {
    const id = item.getAttribute("id");
    const href = item.getAttribute("href");
    if (id && href) manifest.set(id, resolveRelativePath(opfDir, href));
  });

  const spineIds = Array.from(opfDoc.querySelectorAll("spine itemref"))
    .map((el) => el.getAttribute("idref"))
    .filter((x): x is string => Boolean(x));

  const chapters: BookChapter[] = [];
  for (let i = 0; i < spineIds.length; i++) {
    const path = manifest.get(spineIds[i]);
    if (!path) continue;
    const entry = entries.get(path);
    if (!entry) continue;
    try {
      const html = await extractEntryText(buffer, entry);
      const { title, paragraphs } = extractParagraphsFromHtml(html);
      if (paragraphs.length === 0) continue;
      chapters.push({
        title: title && title.length <= 80 ? title : `Chapter ${chapters.length + 1}`,
        paragraphs,
      });
    } catch {
      // Skip unreadable chapter item
    }
  }

  if (!chapters.length) {
    throw new Error("未能从该 EPUB 中解析出正文内容（可能是扫描版或加密 DRM 书籍）。");
  }

  return {
    id: `epub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: bookTitle,
    author,
    chapters,
    lastChapter: 0,
    addedAt: Date.now(),
  };
}

export function parsePlainTextBook(title: string, rawText: string, author?: string): ReaderBook {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  const allParagraphs = normalized
    .split(/\n{2,}|\n(?=\s{2,})/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 0);

  const paragraphs = allParagraphs.length
    ? allParagraphs
    : normalized
        .split(/\n/)
        .map((p) => p.trim())
        .filter(Boolean);

  // Split long TXT files into manageable chapters (~45 paragraphs per section)
  const chunkSize = 45;
  const chapters: BookChapter[] = [];
  for (let i = 0; i < paragraphs.length; i += chunkSize) {
    const slice = paragraphs.slice(i, i + chunkSize);
    chapters.push({
      title: paragraphs.length <= chunkSize ? title : `Part ${chapters.length + 1}`,
      paragraphs: slice,
    });
  }

  return {
    id: `txt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: title.trim() || "未命名文章",
    author,
    chapters: chapters.length ? chapters : [{ title: "正文", paragraphs: [normalized] }],
    lastChapter: 0,
    addedAt: Date.now(),
  };
}
