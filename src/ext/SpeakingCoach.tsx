import { Award, Mic, MicOff, RefreshCw, Send, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import { openWord } from "../lib/router";
import { toast } from "../ui/Toast";
import { lookupWordInAtlas } from "../ui/WordLookup";
import { callAi, extractJsonObject, type ChatMessage } from "./aiClient";
import type { AiConfig } from "./storage";

type SpeakingPart = "part1" | "part2" | "part3";

const TOPICS: Record<SpeakingPart, string[]> = {
  part1: [
    "Hometown & Neighbourhood",
    "Work or Studies",
    "Reading Habits & Books",
    "Daily Routine & Sleep",
    "Public Transport & Travel",
  ],
  part2: [
    "Describe a book or article that changed the way you think. You should say: what it was, when you read it, what it was about, and explain why it influenced you.",
    "Describe a quiet place in your city where you like to spend time. You should say: where it is, how often you go there, what you do there, and explain why you enjoy it.",
    "Describe a skill you learned outside of school that has been useful. You should say: what the skill is, how you learned it, how you use it, and explain why it matters to you.",
  ],
  part3: [
    "Technology & Human Communication",
    "Urbanization & Environmental Sustainability",
    "Lifelong Learning & Future Careers",
  ],
};

interface Turn {
  role: "ai" | "user";
  text: string;
  feedbackZh?: string;
  upgradedEn?: string;
}

interface SpeakingReport {
  overallBand: number;
  fluency: number;
  lexical: number;
  grammar: number;
  pronunciationTip: string;
  summaryZh: string;
  recommendedVocab: { word: string; zh: string }[];
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function speakEnglish(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-GB";
    u.rate = 0.96;
    window.speechSynthesis.speak(u);
  } catch {
    // ignore TTS errors
  }
}

export function SpeakingCoach({ aiConfig, onOpenSettings }: { aiConfig: AiConfig; onOpenSettings: () => void }) {
  const atlas = useAtlas();
  const [part, setPart] = useState<SpeakingPart>("part1");
  const [topic, setTopic] = useState(TOPICS.part1[0]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [report, setReport] = useState<SpeakingReport | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    return () => {
      recRef.current?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const pickPart = (nextPart: SpeakingPart) => {
    setPart(nextPart);
    setTopic(TOPICS[nextPart][0]);
    setTurns([]);
    setReport(null);
  };

  const randomTopic = () => {
    const list = TOPICS[part];
    setTopic(list[Math.floor(Math.random() * list.length)]);
    setTurns([]);
    setReport(null);
  };

  const startSession = async () => {
    if (!aiConfig.apiKey.trim()) {
      onOpenSettings();
      return toast("请先填写你的 AI API Key", "warn");
    }
    setLoading(true);
    setReport(null);
    try {
      const opener = await callAi(
        aiConfig,
        [
          {
            role: "system",
            content: `You are a friendly, authentic IELTS Speaking Examiner conducting ${part.toUpperCase()} on the topic: "${topic}". Ask your first opening question naturally in English (1-3 sentences). No markdown or explanations.`,
          },
          { role: "user", content: "Start the IELTS speaking test now." },
        ],
        { temperature: 0.7 },
      );
      setTurns([{ role: "ai", text: opener }]);
      if (autoSpeak) speakEnglish(opener);
    } catch (e) {
      toast(e instanceof Error ? e.message : "启动考官对话失败", "warn");
    } finally {
      setLoading(false);
    }
  };

  const sendAnswer = async () => {
    const answer = input.trim();
    if (!answer) return;
    if (!aiConfig.apiKey.trim()) {
      onOpenSettings();
      return toast("请先填写你的 AI API Key", "warn");
    }
    const nextTurns: Turn[] = [...turns, { role: "user", text: answer }];
    setTurns(nextTurns);
    setInput("");
    setLoading(true);
    try {
      const historyMsgs: ChatMessage[] = nextTurns.map((t) => ({
        role: t.role === "ai" ? "assistant" : "user",
        content: t.text,
      }));
      const raw = await callAi(
        aiConfig,
        [
          {
            role: "system",
            content: `You are an IELTS Speaking Examiner for ${part.toUpperCase()} (Topic: "${topic}").
After the candidate's latest answer, return ONLY a JSON object:
{
  "feedbackZh": "用简洁简体中文指出语法或表达问题（1-2句话）",
  "upgradedEn": "把考生刚才的回答润色成 Band 8.0+ 自然地道的英文表达",
  "nextQuestion": "Your natural follow-up examiner question in English (1-2 sentences)"
}`,
          },
          ...historyMsgs,
        ],
        { temperature: 0.6, jsonMode: true },
      );
      const parsed = extractJsonObject<{ feedbackZh: string; upgradedEn: string; nextQuestion: string }>(raw);
      setTurns((prev) => {
        const copy = [...prev];
        const lastUserIdx = copy.length - 1;
        if (copy[lastUserIdx]?.role === "user") {
          copy[lastUserIdx] = {
            ...copy[lastUserIdx],
            feedbackZh: parsed.feedbackZh,
            upgradedEn: parsed.upgradedEn,
          };
        }
        return [...copy, { role: "ai", text: parsed.nextQuestion }];
      });
      if (autoSpeak && parsed.nextQuestion) speakEnglish(parsed.nextQuestion);
    } catch (e) {
      toast(e instanceof Error ? e.message : "考官回复失败", "warn");
    } finally {
      setLoading(false);
    }
  };

  const finishAndGrade = async () => {
    const userTurns = turns.filter((t) => t.role === "user");
    if (!userTurns.length) return toast("请至少回答一轮问题后再生成评分报告。", "warn");
    setLoading(true);
    try {
      const transcript = turns.map((t) => `${t.role === "ai" ? "Examiner" : "Candidate"}: ${t.text}`).join("\n");
      const raw = await callAi(
        aiConfig,
        [
          {
            role: "system",
            content: `You are a certified IELTS Speaking Examiner. Grade this ${part.toUpperCase()} transcript and return ONLY JSON:
{
  "overallBand": 6.5,
  "fluency": 6.5,
  "lexical": 6.5,
  "grammar": 6.0,
  "pronunciationTip": "针对发音、重音或语调的中文建议",
  "summaryZh": "整体表现中文点评与提分建议（3句话）",
  "recommendedVocab": [{ "word": "articulate", "zh": "清晰表达的" }]
}`,
          },
          { role: "user", content: transcript },
        ],
        { temperature: 0.35, jsonMode: true },
      );
      const parsed = extractJsonObject<SpeakingReport>(raw);
      setReport(parsed);
      toast(`口语评分完成：Band ${parsed.overallBand}`, "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "生成评分报告失败", "warn");
    } finally {
      setLoading(false);
    }
  };

  const toggleMic = () => {
    if (recording) {
      recRef.current?.stop();
      setRecording(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      return toast("当前设备浏览器不支持原生语音识别，可直接输入英文作答。", "warn");
    }
    const rec = new Ctor();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (e) => {
      const chunks: string[] = [];
      for (let i = 0; i < e.results.length; i++) {
        chunks.push(e.results[i][0]?.transcript || "");
      }
      const spoken = chunks.join(" ").trim();
      if (spoken) setInput((prev) => (prev ? `${prev} ${spoken}` : spoken));
    };
    rec.onerror = () => {
      setRecording(false);
      toast("语音识别未获取到音频，请检查麦克风权限或改用文字输入。", "warn");
    };
    rec.onend = () => setRecording(false);
    recRef.current = rec;
    setRecording(true);
    rec.start();
  };

  return (
    <div className="ext-stack">
      <div className="ext-card ext-stack">
        <div className="ext-between">
          <div className="segmented">
            <button className={part === "part1" ? "is-on" : ""} onClick={() => pickPart("part1")}>
              Part 1 日常问答
            </button>
            <button className={part === "part2" ? "is-on" : ""} onClick={() => pickPart("part2")}>
              Part 2 话题卡
            </button>
            <button className={part === "part3" ? "is-on" : ""} onClick={() => pickPart("part3")}>
              Part 3 深度讨论
            </button>
          </div>
          <div className="ext-row">
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={autoSpeak} onChange={(e) => setAutoSpeak(e.target.checked)} />
              朗读考官提问
            </label>
            <button className="btn btn-ghost" onClick={randomTopic}>
              <RefreshCw size={15} /> 换话题
            </button>
          </div>
        </div>

        <label className="ext-label">
          <strong>当前话题（可自定义）</strong>
          <input className="ext-input" value={topic} onChange={(e) => setTopic(e.target.value)} />
        </label>

        {turns.length === 0 ? (
          <div className="ext-between">
            <p className="ext-note">点击开始后，AI 考官会向你发问；每轮回答都会给出即时语法纠错与 Band 8 地道改写。</p>
            <button className="btn btn-primary" disabled={loading} onClick={startSession}>
              {loading ? "考官准备中…" : "开始模拟口语"}
            </button>
          </div>
        ) : (
          <>
            <div className="chat-log">
              {turns.map((t, idx) => (
                <div key={idx} className={`chat-bubble ${t.role === "ai" ? "is-ai" : "is-user"}`}>
                  <div className="ext-between" style={{ marginBottom: 4 }}>
                    <small style={{ opacity: 0.75 }}>{t.role === "ai" ? "IELTS Examiner" : "You"}</small>
                    {t.role === "ai" && (
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 26, height: 26 }}
                        onClick={() => speakEnglish(t.text)}
                        aria-label="朗读"
                      >
                        <Volume2 size={14} />
                      </button>
                    )}
                  </div>
                  <div>{t.text}</div>
                  {t.feedbackZh && (
                    <div className="chat-feedback" style={{ color: "inherit", opacity: 0.92 }}>
                      <div>点评：{t.feedbackZh}</div>
                      {t.upgradedEn && <div style={{ marginTop: 4 }}>提分表达：{t.upgradedEn}</div>}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="ext-row">
              <button
                type="button"
                className={`btn ${recording ? "btn-primary" : "btn-ghost"}`}
                onClick={toggleMic}
                title="语音输入"
              >
                {recording ? <MicOff size={16} /> : <Mic size={16} />}
                {recording ? "停止录音" : "语音回答"}
              </button>
              <input
                className="ext-input"
                style={{ flex: 1 }}
                placeholder="输入或语音说出你的英文回答…"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendAnswer();
                  }
                }}
              />
              <button className="btn btn-primary" disabled={loading || !input.trim()} onClick={sendAnswer}>
                <Send size={15} /> 发送
              </button>
              <button className="btn btn-ghost" disabled={loading} onClick={finishAndGrade}>
                <Award size={15} /> 结束评分
              </button>
            </div>
          </>
        )}
      </div>

      {report && (
        <div className="ext-card ext-stack">
          <div className="ext-between">
            <h3 style={{ margin: 0, fontFamily: "var(--serif)" }}>雅思口语模考报告</h3>
            <span className="ext-badge is-gold">预估总分 Band {report.overallBand}</span>
          </div>
          <div className="band-grid">
            <div className="band-box">
              <small>流利连贯 FC</small>
              <strong>{report.fluency}</strong>
            </div>
            <div className="band-box">
              <small>词汇资源 LR</small>
              <strong>{report.lexical}</strong>
            </div>
            <div className="band-box">
              <small>语法多样 GRA</small>
              <strong>{report.grammar}</strong>
            </div>
          </div>
          <p style={{ margin: 0, lineHeight: 1.7 }}>{report.summaryZh}</p>
          <p className="ext-note">发音与语调建议：{report.pronunciationTip}</p>
          {report.recommendedVocab?.length > 0 && (
            <div className="reader-vocab-chips">
              {report.recommendedVocab.map((v, idx) => {
                const hit = lookupWordInAtlas(atlas, v.word);
                return (
                  <button
                    key={idx}
                    className="reader-vocab-chip"
                    onClick={() => (hit ? openWord(hit.id) : toast(`${v.word}：${v.zh}`))}
                  >
                    <b>{v.word}</b>
                    <small style={{ color: "var(--ink-3)" }}>{v.zh}</small>
                    {hit && <span className="ext-badge is-gold">词光</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
