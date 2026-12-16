import { RefreshCw, Send, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { useAtlas } from "../atlas/context";
import { openWord } from "../lib/router";
import { toast } from "../ui/Toast";
import { lookupWordInAtlas } from "../ui/WordLookup";
import { callAi, extractJsonObject } from "./aiClient";
import { loadWritingHistory, saveWritingHistory, type AiConfig, type WritingRecord } from "./storage";

const SAMPLE_PROMPTS = {
  task2: [
    "Some people believe that governments should invest more money in public transportation rather than building new roads. To what extent do you agree or disagree?",
    "In many countries, young people are increasingly leaving rural areas to live and work in large cities. What are the causes of this trend, and what problems does it create?",
    "Artificial intelligence is rapidly transforming the modern workplace. Do the advantages of this development outweigh the disadvantages?",
    "Some argue that university education should be free for everyone, regardless of their financial background. Discuss both views and give your own opinion.",
  ],
  task1: [
    "The chart below shows the percentage of households with access to renewable energy in four European countries between 2010 and 2025. Summarise the information by selecting and reporting the main features.",
    "You recently stayed at a hotel where you experienced poor service. Write a letter to the hotel manager explaining what happened and what action you would like them to take.",
  ],
};

interface WritingFeedback {
  overallBand: number;
  scores: {
    taskResponse: number;
    coherence: number;
    lexical: number;
    grammar: number;
  };
  summaryZh: string;
  corrections: { original: string; improved: string; reasonZh: string }[];
  recommendedVocab: { word: string; zh: string; usage: string }[];
  modelRewrite: string;
}

export function WritingCoach({ aiConfig, onOpenSettings }: { aiConfig: AiConfig; onOpenSettings: () => void }) {
  const atlas = useAtlas();
  const [task, setTask] = useState<"task1" | "task2">("task2");
  const [prompt, setPrompt] = useState(SAMPLE_PROMPTS.task2[0]);
  const [essay, setEssay] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<WritingFeedback | null>(null);
  const [history, setHistory] = useState<WritingRecord[]>(() => loadWritingHistory());

  const wordCount = useMemo(() => (essay.trim() ? essay.trim().split(/\s+/).length : 0), [essay]);
  const targetMin = task === "task2" ? 250 : 150;

  const pickRandomPrompt = () => {
    const pool = SAMPLE_PROMPTS[task];
    const next = pool[Math.floor(Math.random() * pool.length)];
    setPrompt(next);
  };

  const handleEvaluate = async () => {
    if (!aiConfig.apiKey.trim()) {
      onOpenSettings();
      return toast("请先填写你的 AI API Key", "warn");
    }
    if (wordCount < 30) {
      return toast("作文内容太短，请至少写 30 个英文单词再提交批改。", "warn");
    }
    setLoading(true);
    try {
      const sys = `You are a senior IELTS Writing Examiner. Evaluate the user's IELTS ${task.toUpperCase()} essay strictly using official IELTS criteria.
Return ONLY a valid JSON object matching this exact schema:
{
  "overallBand": 6.5,
  "scores": { "taskResponse": 6.5, "coherence": 6.5, "lexical": 6.0, "grammar": 6.5 },
  "summaryZh": "用简体中文总结整体表现、主要失分点和最快的提分建议（3-4句话）",
  "corrections": [
    { "original": "原句", "improved": "修改后的高分句", "reasonZh": "中文解析错误或升级原因" }
  ],
  "recommendedVocab": [
    { "word": "mitigate", "zh": "缓解；减轻", "usage": "搭配或例句" }
  ],
  "modelRewrite": "A concise Band 8.0+ improved version of the essay (1-2 key paragraphs or full rewrite)"
}
Provide 3 to 5 corrections and 5 to 8 high-band IELTS vocabulary words.`;

      const raw = await callAi(
        aiConfig,
        [
          { role: "system", content: sys },
          { role: "user", content: `Prompt:\n${prompt}\n\nStudent Essay (${wordCount} words):\n${essay}` },
        ],
        { temperature: 0.35, jsonMode: true },
      );
      const parsed = extractJsonObject<WritingFeedback>(raw);
      setFeedback(parsed);

      const rec: WritingRecord = {
        id: `w-${Date.now()}`,
        task,
        prompt,
        essay,
        overallBand: parsed.overallBand,
        resultJson: JSON.stringify(parsed),
        createdAt: Date.now(),
      };
      const nextHist = [rec, ...history].slice(0, 15);
      setHistory(nextHist);
      saveWritingHistory(nextHist);
      toast(`批改完成：预估总分 Band ${parsed.overallBand}`, "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "批改失败，请检查网络或 API Key", "warn");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ext-stack">
      <div className="ext-card ext-stack">
        <div className="ext-between">
          <div className="segmented">
            <button
              className={task === "task2" ? "is-on" : ""}
              onClick={() => {
                setTask("task2");
                setPrompt(SAMPLE_PROMPTS.task2[0]);
              }}
            >
              Task 2 大作文
            </button>
            <button
              className={task === "task1" ? "is-on" : ""}
              onClick={() => {
                setTask("task1");
                setPrompt(SAMPLE_PROMPTS.task1[0]);
              }}
            >
              Task 1 小作文
            </button>
          </div>
          <button className="btn btn-ghost" onClick={pickRandomPrompt}>
            <RefreshCw size={15} /> 换一道真题风格题目
          </button>
        </div>

        <label className="ext-label">
          <strong>写作题目（可自行编辑）</strong>
          <textarea
            className="ext-textarea"
            style={{ minHeight: 74 }}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>

        <label className="ext-label">
          <div className="ext-between">
            <strong>你的英文作文</strong>
            <span className={`ext-badge ${wordCount >= targetMin ? "is-sage" : "is-gold"}`}>
              {wordCount} / 建议 ≥ {targetMin} 词
            </span>
          </div>
          <textarea
            className="ext-textarea"
            style={{ minHeight: 210 }}
            placeholder="Write your IELTS essay here..."
            value={essay}
            onChange={(e) => setEssay(e.target.value)}
          />
        </label>

        <div className="ext-between">
          <p className="ext-note">AI 将按雅思四维评分标准批改，并把推荐高分词直接关联到词光词卡。</p>
          <button className="btn btn-primary" disabled={loading} onClick={handleEvaluate}>
            {loading ? <Sparkles size={16} /> : <Send size={16} />}
            {loading ? "考官批改中…" : "提交 AI 批改"}
          </button>
        </div>
      </div>

      {feedback && (
        <div className="ext-card ext-stack">
          <div className="ext-between">
            <h3 style={{ margin: 0, fontFamily: "var(--serif)" }}>雅思写作评分报告</h3>
            <span className="ext-badge is-gold">预估总分 Band {feedback.overallBand}</span>
          </div>

          <div className="band-grid">
            <div className="band-box">
              <small>任务回应 TR/TA</small>
              <strong>{feedback.scores?.taskResponse ?? "-"}</strong>
            </div>
            <div className="band-box">
              <small>连贯衔接 CC</small>
              <strong>{feedback.scores?.coherence ?? "-"}</strong>
            </div>
            <div className="band-box">
              <small>词汇资源 LR</small>
              <strong>{feedback.scores?.lexical ?? "-"}</strong>
            </div>
            <div className="band-box">
              <small>语法准确 GRA</small>
              <strong>{feedback.scores?.grammar ?? "-"}</strong>
            </div>
          </div>

          <p style={{ margin: 0, lineHeight: 1.7 }}>{feedback.summaryZh}</p>

          {feedback.corrections?.length > 0 && (
            <div className="ext-stack">
              <h4 className="eyebrow" style={{ margin: 0 }}>
                逐句纠错与提分润色
              </h4>
              {feedback.corrections.map((c, idx) => (
                <div key={idx} style={{ background: "var(--paper)", padding: 12, borderRadius: "var(--r-sm)", border: "1px solid var(--line)" }}>
                  <p style={{ margin: "0 0 6px", color: "var(--terra-ink)", textDecoration: "line-through", fontSize: 13.5 }}>
                    {c.original}
                  </p>
                  <p style={{ margin: "0 0 6px", color: "var(--sage-ink)", fontWeight: 600, fontSize: 14 }}>
                    {c.improved}
                  </p>
                  <p className="ext-note">{c.reasonZh}</p>
                </div>
              ))}
            </div>
          )}

          {feedback.recommendedVocab?.length > 0 && (
            <div>
              <h4 className="eyebrow" style={{ margin: "0 0 8px" }}>
                推荐高分词汇（点击可打开词光词卡）
              </h4>
              <div className="reader-vocab-chips">
                {feedback.recommendedVocab.map((v, idx) => {
                  const hit = lookupWordInAtlas(atlas, v.word);
                  return (
                    <button
                      key={idx}
                      className="reader-vocab-chip"
                      onClick={() => {
                        if (hit) openWord(hit.id);
                        else toast(`${v.word}：${v.zh}（${v.usage}）`);
                      }}
                      title={v.usage}
                    >
                      <b>{v.word}</b>
                      <small style={{ color: "var(--ink-3)" }}>{v.zh}</small>
                      {hit && <span className="ext-badge is-gold">词光</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {feedback.modelRewrite && (
            <div>
              <h4 className="eyebrow" style={{ margin: "0 0 8px" }}>
                Band 8.0+ 高分范文改写
              </h4>
              <div style={{ background: "var(--paper)", padding: 14, borderRadius: "var(--r-sm)", whiteSpace: "pre-wrap", lineHeight: 1.75, fontFamily: "var(--serif)", fontSize: 15 }}>
                {feedback.modelRewrite}
              </div>
            </div>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div className="ext-card ext-stack">
          <h4 className="eyebrow" style={{ margin: 0 }}>
            最近批改记录（{history.length}）
          </h4>
          <div className="reader-books">
            {history.slice(0, 5).map((h) => (
              <button
                key={h.id}
                className="reader-book-item"
                onClick={() => {
                  setTask(h.task);
                  setPrompt(h.prompt);
                  setEssay(h.essay);
                  try {
                    setFeedback(JSON.parse(h.resultJson));
                  } catch {
                    // ignore
                  }
                }}
              >
                <div className="reader-book-meta">
                  <b>{h.prompt}</b>
                  <small>{new Date(h.createdAt).toLocaleString()}</small>
                </div>
                <span className="ext-badge is-gold">Band {h.overallBand}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
