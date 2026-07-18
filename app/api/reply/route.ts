import { NextResponse } from "next/server";

/**
 * /api/reply — Phase E의 "❓ 질문 있어요"
 * 부모가 자기 언어로 적은 질문을 선생님께 보낼 정중한 한국어(합니다체)로 바꾸고,
 * 부모가 보내기 전에 뜻을 확인할 수 있도록 같은 의미의 짧은 설명을 목표 언어로 돌려준다.
 * 이미지 재분석은 하지 않아서, analyze 호출 없이도 질문만 빠르게 변환할 수 있다.
 */

const GEMINI_MODEL_CHAIN = [
  "gemini-3.5-flash",
  "gemini-3-flash-preview",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
] as const;

// analyze와 동일하게 개발 중에는 lite부터 (배포 전 체인 맨 앞으로 되돌릴 것)
const DEV_START_MODEL: (typeof GEMINI_MODEL_CHAIN)[number] = "gemini-3.1-flash-lite";
const START_INDEX = Math.max(0, GEMINI_MODEL_CHAIN.indexOf(DEV_START_MODEL));
const MODELS_TO_TRY = GEMINI_MODEL_CHAIN.slice(START_INDEX);

function geminiEndpointFor(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
}

const GEMINI_TIMEOUT_MS = 20000;

const LANG_NAMES: Record<string, string> = {
  ko: "Korean",
  en: "English",
  vi: "Vietnamese",
  "zh-CN": "Simplified Chinese",
  "zh-TW": "Traditional Chinese",
  tl: "Tagalog",
  ru: "Russian",
  km: "Khmer",
  mn: "Mongolian (Cyrillic script)",
  th: "Thai",
  ja: "Japanese",
};

function sanitizeCustomLangName(raw: string): string {
  const collapsed = raw.replace(/[\r\n]+/g, " ").trim().slice(0, 30);
  const safe = collapsed.replace(/[^\p{L}\p{N} '-]/gu, "").trim();
  return safe.slice(0, 30);
}

function resolveLangName(lang: string): string {
  if (LANG_NAMES[lang]) return LANG_NAMES[lang];
  const custom = sanitizeCustomLangName(lang);
  return custom || LANG_NAMES.en;
}

/** 부모가 적은 질문 텍스트 — 프롬프트 인젝션 방지용으로 길이/개행만 제한 */
function sanitizeQuestion(raw: string): string {
  return raw.replace(/[\r\n]+/g, " ").trim().slice(0, 500);
}

function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

export async function POST(req: Request) {
  let body: { text?: unknown; lang?: unknown; context?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "질문이 없어요" }, { status: 400 });
  }

  const text = typeof body.text === "string" ? sanitizeQuestion(body.text) : "";
  if (!text) {
    return NextResponse.json({ error: "질문이 없어요" }, { status: 400 });
  }

  const lang = typeof body.lang === "string" ? body.lang : "en";
  const langName = resolveLangName(lang);
  // 안내문 제목 정도만 참고용으로 넘김 — 길면 잘라도 충분
  const context =
    typeof body.context === "string"
      ? body.context.replace(/[\r\n]+/g, " ").trim().slice(0, 120)
      : "";

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "서버에 API 키가 설정되지 않았어요" }, { status: 500 });
  }

  const prompt = `A foreign parent in Korea wants to message their child's teacher.

Convert the parent's question into a polite Korean message (합니다체, 2-3 short sentences)
suitable to send to a teacher via text/KakaoTalk.

PARENT LANGUAGE: ${langName}
NOTICE CONTEXT (optional): ${context || "(none)"}
PARENT QUESTION (in their language or mixed): """${text}"""

Output ONLY valid JSON:
{
  "ko": "the polite Korean message to send",
  "meaning": "a short paraphrase of that Korean message in ${langName}, so the parent knows what they are about to send"
}

Rules:
- Do not invent facts not implied by the question.
- Keep "ko" in Korean only.
- Keep "meaning" in ${langName} only.
- If you cannot write ${langName} reliably, write "meaning" in English.`;

  const requestBody = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.3,
      maxOutputTokens: 1024,
      thinkingConfig: { thinkingBudget: 0 },
    },
  });

  let geminiRes: Response | null = null;
  for (const model of MODELS_TO_TRY) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
    try {
      const res = await fetch(geminiEndpointFor(model), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: requestBody,
        signal: controller.signal,
      });
      if (res.ok || (res.status !== 429 && res.status !== 404)) {
        geminiRes = res;
        break;
      }
    } catch {
      return NextResponse.json(
        { error: "답장을 만들지 못했어요. 다시 시도해주세요." },
        { status: 502 },
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  if (!geminiRes) {
    return NextResponse.json({ error: "잠시 후 다시 시도해주세요" }, { status: 429 });
  }
  if (!geminiRes.ok) {
    if (geminiRes.status === 429) {
      return NextResponse.json({ error: "잠시 후 다시 시도해주세요" }, { status: 429 });
    }
    return NextResponse.json(
      { error: "답장을 만들지 못했어요. 다시 시도해주세요." },
      { status: 502 },
    );
  }

  let geminiJson: unknown;
  try {
    geminiJson = await geminiRes.json();
  } catch {
    return NextResponse.json(
      { error: "답장을 이해하지 못했어요. 다시 시도해주세요." },
      { status: 502 },
    );
  }

  const rawText = (
    geminiJson as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    }
  )?.candidates?.[0]?.content?.parts?.[0]?.text;

  if (typeof rawText !== "string") {
    return NextResponse.json(
      { error: "답장을 이해하지 못했어요. 다시 시도해주세요." },
      { status: 502 },
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripCodeFence(rawText));
  } catch {
    return NextResponse.json(
      { error: "답장을 이해하지 못했어요. 다시 시도해주세요." },
      { status: 502 },
    );
  }

  const r = (parsed ?? {}) as Record<string, unknown>;
  const ko = typeof r.ko === "string" ? r.ko.trim() : "";
  const meaning = typeof r.meaning === "string" ? r.meaning.trim() : "";
  if (!ko) {
    return NextResponse.json(
      { error: "답장을 이해하지 못했어요. 다시 시도해주세요." },
      { status: 502 },
    );
  }

  return NextResponse.json({ ko, meaning }, { status: 200 });
}
