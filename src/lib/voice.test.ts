import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { AUDIO_MIME_CANDIDATES, cleanTranscript, extensionForMime, formatClock, MAX_AUDIO_BYTES, pickRecordingMime } from "./voice";
import { GET, POST } from "@/app/api/transcribe/route";

describe("voice helpers", () => {
  it("maps recorder mime types to extensions OpenAI understands", () => {
    expect(extensionForMime("audio/webm;codecs=opus")).toBe("webm");
    expect(extensionForMime("audio/mp4")).toBe("mp4");
    expect(extensionForMime("audio/ogg; codecs=opus")).toBe("ogg");
    expect(extensionForMime("audio/wav")).toBe("wav");
    expect(extensionForMime("text/plain")).toBeNull();
    expect(extensionForMime("")).toBeNull();
    // every format we might record is one we can upload
    for (const m of AUDIO_MIME_CANDIDATES) expect(extensionForMime(m)).not.toBeNull();
  });

  it("picks the first recordable format, and survives a throwing check", () => {
    expect(pickRecordingMime((m) => m === "audio/mp4")).toBe("audio/mp4");
    expect(pickRecordingMime(() => true)).toBe(AUDIO_MIME_CANDIDATES[0]);
    expect(pickRecordingMime(() => false)).toBeUndefined();
    expect(
      pickRecordingMime(() => {
        throw new Error("nope");
      }),
    ).toBeUndefined();
  });

  it("tidies transcripts and drops empty ones", () => {
    expect(cleanTranscript("  hello   there \n friend ")).toBe("hello there friend");
    expect(cleanTranscript(" . ")).toBe("");
    expect(cleanTranscript("")).toBe("");
  });

  it("formats the recording clock", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(9.7)).toBe("0:09");
    expect(formatClock(125)).toBe("2:05");
  });
});

describe("/api/transcribe", () => {
  const key = process.env.OPENAI_API_KEY;
  const post = (form: FormData) => POST(new NextRequest("http://localhost/api/transcribe", { method: "POST", body: form }));
  const clip = (type = "audio/webm;codecs=opus", size = 2000) => new Blob([new Uint8Array(size)], { type });

  beforeEach(() => {
    delete process.env.OPENAI_API_KEY;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    if (key === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = key;
  });

  it("says it's unavailable without a key, and never calls out", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(await (await GET()).json()).toEqual({ available: false });
    const form = new FormData();
    form.append("audio", clip(), "speech");
    const res = await post(form);
    expect(res.status).toBe(503);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("sends the clip to gpt-transcribe with the right file name and returns tidy text", async () => {
    process.env.OPENAI_API_KEY = "sk-test";
    const fetchSpy = vi.fn(async (_url: string, init: RequestInit) => {
      const body = init.body as FormData;
      expect(body.get("model")).toBe("gpt-transcribe");
      expect((body.get("file") as File).name).toBe("speech.webm");
      expect((init.headers as Record<string, string>).authorization).toBe("Bearer sk-test");
      return new Response(JSON.stringify({ text: "  a tool for   bakers " }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchSpy);
    expect(await (await GET()).json()).toEqual({ available: true });
    const form = new FormData();
    form.append("audio", clip(), "speech");
    const res = await post(form);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "a tool for bakers", available: true });
    expect(fetchSpy).toHaveBeenCalledWith("https://api.openai.com/v1/audio/transcriptions", expect.anything());
  });

  it("rejects missing, oversized and non-audio uploads without calling out", async () => {
    process.env.OPENAI_API_KEY = "sk-test";
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect((await post(new FormData())).status).toBe(400);
    const big = new FormData();
    big.append("audio", clip("audio/webm", MAX_AUDIO_BYTES + 1), "speech");
    expect((await post(big)).status).toBe(413);
    const text = new FormData();
    text.append("audio", clip("text/plain"), "speech");
    expect((await post(text)).status).toBe(415);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reports an upstream failure as a 502", async () => {
    process.env.OPENAI_API_KEY = "sk-test";
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500 })));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const form = new FormData();
    form.append("audio", clip("audio/mp4"), "speech");
    expect((await post(form)).status).toBe(502);
  });
});
