import { BookmarkPlus, BookOpen, ChevronLeft, ChevronRight, FileText, Plus, Trash2, Upload } from "lucide-react";
import { Fragment, useMemo, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import type { WordRef } from "../atlas/types";
import { openWord } from "../lib/router";
import { isKnown, store, useStore } from "../store/store";
import { toast } from "../ui/Toast";
import { lookupWordInAtlas } from "../ui/WordLookup";
import { parseEpubFile, parsePlainTextBook } from "./epub";
import { loadUserBooks, saveUserBooks, type ReaderBook } from "./storage";

const BUILTIN_BOOKS: ReaderBook[] = [
  {
    id: "builtin-urban-climate",
    title: "Urban Microclimates & Green Architecture",
    author: "IELTS Reading Sample",
    builtIn: true,
    addedAt: 0,
    lastChapter: 0,
    chapters: [
      {
        title: "Part 1: Concrete Islands",
        paragraphs: [
          "Across the globe, rapid urbanization has transformed natural landscapes into dense networks of asphalt, concrete, and glass. While metropolitan areas stimulate economic innovation and cultural exchange, they also generate a striking environmental phenomenon known as the urban heat island effect.",
          "Dark surfaces absorb solar radiation throughout the afternoon and release thermal energy slowly after sunset. Consequently, nighttime temperatures in city centres can remain several degrees higher than those in surrounding rural regions, intensifying energy demand for air conditioning and exacerbating respiratory ailments among vulnerable residents.",
          "To mitigate these adverse consequences, progressive architects and municipal planners are reimagining how buildings interact with their ecosystems. Vertical forests, permeable pavements, and reflective rooftops have emerged as practical interventions that cool neighbourhoods while restoring biodiversity.",
        ],
      },
      {
        title: "Part 2: Designing for Resilience",
        paragraphs: [
          "In Singapore and Milan, residential towers wrapped in native shrubs demonstrate that high-density housing need not sacrifice ecological vitality. Vegetation filters airborne pollutants, dampens traffic noise, and provides shaded corridors that encourage pedestrians to walk rather than rely on private vehicles.",
          "Nevertheless, critics caution that green infrastructure requires sustained financial investment and meticulous maintenance. Without equitable policy frameworks, ambitious eco-districts risk inflating property values and displacing the very communities they were intended to protect.",
        ],
      },
    ],
  },
  {
    id: "builtin-pride-prejudice",
    title: "Pride and Prejudice (Chapter 1)",
    author: "Jane Austen (Public Domain)",
    builtIn: true,
    addedAt: 0,
    lastChapter: 0,
    chapters: [
      {
        title: "Chapter 1",
        paragraphs: [
          "It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.",
          "However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered the rightful property of some one or other of their daughters.",
          "\"My dear Mr. Bennet,\" said his lady to him one day, \"have you heard that Netherfield Park is let at last?\" Mr. Bennet replied that he had not. \"But it is,\" returned she; \"for Mrs. Long has just been here, and she told me all about it.\"",
          "Mr. Bennet was so odd a mixture of quick parts, sarcastic humour, reserve, and caprice, that the experience of three-and-twenty years had been insufficient to make his wife understand his character.",
        ],
      },
    ],
  },
];

export function Reader() {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const [userBooks, setUserBooks] = useState<ReaderBook[]>(() => loadUserBooks());
  const allBooks = useMemo(() => [...userBooks, ...BUILTIN_BOOKS], [userBooks]);
  const [activeId, setActiveId] = useState<string>(() => allBooks[0]?.id ?? "");
  const [chapterIdx, setChapterIdx] = useState<number>(0);
  const [fontSize, setFontSize] = useState<number>(17);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const activeBook = useMemo(
    () => allBooks.find((b) => b.id === activeId) ?? allBooks[0],
    [allBooks, activeId],
  );
  const safeChapterIdx = activeBook
    ? Math.max(0, Math.min(chapterIdx, activeBook.chapters.length - 1))
    : 0;
  const chapter = activeBook?.chapters[safeChapterIdx];

  const selectBook = (book: ReaderBook) => {
    setActiveId(book.id);
    setChapterIdx(book.lastChapter || 0);
  };

  const updateChapter = (next: number) => {
    setChapterIdx(next);
    if (activeBook && !activeBook.builtIn) {
      const updated = userBooks.map((b) => (b.id === activeBook.id ? { ...b, lastChapter: next } : b));
      setUserBooks(updated);
      saveUserBooks(updated);
    }
  };

  const handleImportFile = async (file: File) => {
    setImporting(true);
    try {
      let book: ReaderBook;
      if (file.name.toLowerCase().endsWith(".epub")) {
        book = await parseEpubFile(file);
      } else {
        const text = await file.text();
        book = parsePlainTextBook(file.name.replace(/\.txt$/i, ""), text);
      }
      const next = [book, ...userBooks];
      setUserBooks(next);
      saveUserBooks(next);
      setActiveId(book.id);
      setChapterIdx(0);
      toast(`已导入《${book.title}》（${book.chapters.length} 节）`, "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "导入失败，请检查文件格式", "warn");
    } finally {
      setImporting(false);
    }
  };

  const handleSavePaste = () => {
    if (!pasteText.trim()) return toast("请先粘贴英文文章内容", "warn");
    const book = parsePlainTextBook(pasteTitle || "自定义外刊阅读", pasteText);
    const next = [book, ...userBooks];
    setUserBooks(next);
    saveUserBooks(next);
    setActiveId(book.id);
    setChapterIdx(0);
    setPasteTitle("");
    setPasteText("");
    setShowPaste(false);
    toast(`已添加《${book.title}》`, "ok");
  };

  const handleDeleteBook = (id: string) => {
    const next = userBooks.filter((b) => b.id !== id);
    setUserBooks(next);
    saveUserBooks(next);
    if (activeId === id) {
      setActiveId(next[0]?.id ?? BUILTIN_BOOKS[0].id);
      setChapterIdx(0);
    }
    toast("已移除书籍");
  };

  const bookmarkSet = useMemo(() => new Set(progress.bookmarks), [progress.bookmarks]);

  // Extract unique Atlas words in the current chapter
  const chapterWords = useMemo(() => {
    if (!chapter) return [] as WordRef[];
    const seen = new Set<string>();
    const found: WordRef[] = [];
    for (const para of chapter.paragraphs) {
      const tokens = para.match(/[A-Za-z]+(?:-[A-Za-z]+)*/g) || [];
      for (const tok of tokens) {
        const hit = lookupWordInAtlas(atlas, tok);
        if (hit && !seen.has(hit.id)) {
          seen.add(hit.id);
          found.push(hit);
        }
      }
    }
    return found;
  }, [atlas, chapter]);

  const unlearnedWords = useMemo(
    () => chapterWords.filter((w) => !progress.cards[w.id] && !isKnown(progress, w.id)),
    [chapterWords, progress],
  );

  const bookmarkAllUnlearned = () => {
    if (!unlearnedWords.length) return toast("本节词光词汇你都已经学过啦！", "ok");
    let added = 0;
    store.progress((p) => {
      const existing = new Set(p.bookmarks);
      const next = [...p.bookmarks];
      for (const w of unlearnedWords) {
        if (!existing.has(w.id)) {
          existing.add(w.id);
          next.unshift(w.id);
          added++;
        }
      }
      return { ...p, bookmarks: next };
    });
    toast(added > 0 ? `已收藏 ${added} 个本节生词到词本` : "本节生词已全部在收藏夹中", "ok");
  };

  return (
    <div className="reader-layout">
      <aside className="ext-card ext-stack">
        <div className="ext-between">
          <h3 className="eyebrow" style={{ margin: 0 }}>
            <BookOpen size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
            书架
          </h3>
          <span className="ext-badge">{allBooks.length} 本</span>
        </div>

        <div className="ext-row">
          <button className="btn btn-primary" style={{ flex: 1 }} disabled={importing} onClick={() => fileRef.current?.click()}>
            <Upload size={15} /> {importing ? "解析中…" : "导入 EPUB / TXT"}
          </button>
          <button className="btn btn-ghost" onClick={() => setShowPaste((v) => !v)} title="粘贴英文文章">
            <Plus size={16} /> 粘贴
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".epub,.txt,application/epub+zip,text/plain"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportFile(f);
              e.target.value = "";
            }}
          />
        </div>

        {showPaste && (
          <div className="ext-stack" style={{ paddingTop: 6 }}>
            <input
              className="ext-input"
              placeholder="文章标题（如 Economist 精读）"
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
            />
            <textarea
              className="ext-textarea"
              style={{ minHeight: 110 }}
              placeholder="粘贴英文段落，支持自动识别词光 7,298 雅思词汇…"
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
            />
            <div className="ext-row">
              <button className="btn btn-primary" onClick={handleSavePaste}>
                开始阅读
              </button>
              <button className="btn btn-ghost" onClick={() => setShowPaste(false)}>
                取消
              </button>
            </div>
          </div>
        )}

        <div className="reader-books">
          {allBooks.map((b) => (
            <div
              key={b.id}
              className={`reader-book-item ${activeBook?.id === b.id ? "is-on" : ""}`}
              onClick={() => selectBook(b)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && selectBook(b)}
            >
              <div className="reader-book-meta">
                <b>{b.title}</b>
                <small>
                  {b.author ? `${b.author} · ` : ""}
                  {b.chapters.length} 节
                </small>
              </div>
              {!b.builtIn && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="删除书籍"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteBook(b.id);
                  }}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          ))}
        </div>

        <p className="ext-note">点击文中带虚线的英文单词，即可直接弹出词光插画词卡、听英美发音并一键收藏复习。</p>
      </aside>

      <section className="ext-card ext-stack">
        {activeBook && chapter ? (
          <>
            <div className="ext-between">
              <div>
                <h2 style={{ margin: 0, fontFamily: "var(--serif)", fontSize: 22 }}>{activeBook.title}</h2>
                <p className="ext-note" style={{ marginTop: 4 }}>
                  {chapter.title} · 命中词光词库 <b>{chapterWords.length}</b> 词（未学 <b>{unlearnedWords.length}</b> 词）
                </p>
              </div>
              <div className="ext-row">
                <button className="btn btn-ghost" onClick={() => setFontSize((s) => Math.max(14, s - 1))}>
                  A-
                </button>
                <button className="btn btn-ghost" onClick={() => setFontSize((s) => Math.min(24, s + 1))}>
                  A+
                </button>
              </div>
            </div>

            {activeBook.chapters.length > 1 && (
              <div className="ext-row">
                <button
                  className="btn btn-ghost"
                  disabled={safeChapterIdx <= 0}
                  onClick={() => updateChapter(safeChapterIdx - 1)}
                >
                  <ChevronLeft size={16} /> 上一节
                </button>
                <select
                  className="ext-select"
                  style={{ flex: 1, minWidth: 160 }}
                  value={safeChapterIdx}
                  onChange={(e) => updateChapter(Number(e.target.value))}
                >
                  {activeBook.chapters.map((c, idx) => (
                    <option key={idx} value={idx}>
                      {idx + 1}. {c.title}
                    </option>
                  ))}
                </select>
                <button
                  className="btn btn-ghost"
                  disabled={safeChapterIdx >= activeBook.chapters.length - 1}
                  onClick={() => updateChapter(safeChapterIdx + 1)}
                >
                  下一节 <ChevronRight size={16} />
                </button>
              </div>
            )}

            <div className="ext-divider" />

            <article className="reader-article" style={{ fontSize }}>
              {chapter.paragraphs.map((para, pIdx) => (
                <p key={pIdx}>
                  {para.split(/([A-Za-z]+(?:-[A-Za-z]+)*)/g).map((part, i) => {
                    if (!part) return null;
                    if (/^[A-Za-z]/.test(part)) {
                      const hit = lookupWordInAtlas(atlas, part);
                      if (hit) {
                        const learned = Boolean(progress.cards[hit.id] || isKnown(progress, hit.id));
                        const saved = bookmarkSet.has(hit.id);
                        return (
                          <span
                            key={i}
                            className={`reader-word ${learned ? "is-learned" : ""} ${saved ? "is-saved" : ""}`}
                            onClick={() => openWord(hit.id)}
                            title={`${hit.word} · ${hit.zh}`}
                          >
                            {part}
                          </span>
                        );
                      }
                    }
                    return <Fragment key={i}>{part}</Fragment>;
                  })}
                </p>
              ))}
            </article>

            <div className="ext-divider" />

            <div>
              <div className="ext-between">
                <span className="eyebrow" style={{ margin: 0 }}>
                  <FileText size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
                  本节未学词光词汇（{unlearnedWords.length}）
                </span>
                <button className="btn btn-ghost" onClick={bookmarkAllUnlearned}>
                  <BookmarkPlus size={15} /> 一键收藏本节生词
                </button>
              </div>
              {unlearnedWords.length > 0 ? (
                <div className="reader-vocab-chips">
                  {unlearnedWords.slice(0, 60).map((w) => (
                    <button key={w.id} className="reader-vocab-chip" onClick={() => openWord(w.id)}>
                      <b>{w.word}</b>
                      <small style={{ color: "var(--ink-3)" }}>{atlas.cefr[w.cefr] ?? ""}</small>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="ext-note" style={{ marginTop: 8 }}>
                  本节命中的所有词光雅思词汇你都已经掌握或正在学习中。
                </p>
              )}
            </div>
          </>
        ) : (
          <p className="ext-note">请从左侧选择或导入一本书籍开始阅读。</p>
        )}
      </section>
    </div>
  );
}
