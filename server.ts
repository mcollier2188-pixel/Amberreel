import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

const VALID_MOOD_IDS = [
  "midnight-study",
  "rainy-cafe",
  "golden-cassette",
  "warm-jazzhop",
  "kyoto-rain",
  "bossa-study",
  "neo-soul-groove",
  "night-drive",
  "deep-drift",
  "nostalgic-tape",
];

const VALID_INSTRUMENT_IDS = [
  "rhodes",
  "dusty-drums",
  "upright-bass",
  "muted-trumpet",
  "nylon-guitar",
  "analog-synth",
  "felt-piano",
  "kalimba",
  "vibraphone",
  "vinyl-sax",
  "cello",
  "flute",
];

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw Object.assign(
      new Error("Gemini API key is not configured. Please attach a billing-enabled Gemini API key in Settings > Secrets."),
      { statusCode: 500 }
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function formatApiError(err: unknown): { status: number; message: string } {
  const rawMessage =
    err instanceof Error ? err.message : typeof err === "string" ? err : "Unexpected generation error.";
  const statusFromErr =
    typeof err === "object" && err !== null && "statusCode" in err
      ? Number((err as { statusCode?: number }).statusCode)
      : typeof err === "object" && err !== null && "status" in err
        ? Number((err as { status?: number }).status)
        : 500;

  if (
    rawMessage.includes("API_KEY_INVALID") ||
    rawMessage.includes("PERMISSION_DENIED") ||
    statusFromErr === 403
  ) {
    return {
      status: 403,
      message:
        "API key permission denied or invalid. Please verify your billing-enabled Gemini API key in Settings > Secrets.",
    };
  }
  if (rawMessage.includes("RESOURCE_EXHAUSTED") || statusFromErr === 429) {
    return {
      status: 429,
      message:
        "Quota limit reached for music generation. Ensure a billing-enabled Gemini API key is selected in Settings > Secrets, or retry in a moment.",
    };
  }
  if (rawMessage.includes("NOT_FOUND") || statusFromErr === 404) {
    return {
      status: 404,
      message:
        "The selected Gemini or Lyria model was unavailable for this API key. Check that your key has access in Settings > Secrets.",
    };
  }

  return {
    status: statusFromErr >= 400 && statusFromErr < 600 ? statusFromErr : 500,
    message: rawMessage,
  };
}

interface AnalyzeSceneBody {
  imageBase64?: string;
  mimeType?: string;
}

interface GenerateMusicBody {
  moodLabel?: string;
  moodCue?: string;
  bpm?: number;
  instruments?: string[];
  lengthMode?: "clip" | "pro";
  customPrompt?: string;
  titleHint?: string;
  instrumentalOnly?: boolean;
  variationIndex?: number;
  sceneImage?: {
    base64: string;
    mimeType: string;
  } | null;
}

interface GenerateCoverBody {
  title?: string;
  moodLabel?: string;
  instruments?: string[];
  sceneCaption?: string;
}

const VARIATION_CUES: Record<number, string> = {
  1: "Variation Take A: grounded classic analog lo-fi pocket with balanced warm chord voicings.",
  2: "Variation Take B: slightly airier melodic upper voicings, gentle jazz chord inversions, and relaxed off-beat percussion accents.",
  3: "Variation Take C: deeper warm sub-bass pocket, intimate muted harmonies, and dreamy late-night tape shimmer.",
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "20mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true, hasApiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post("/api/analyze-scene", async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType } = (req.body ?? {}) as AnalyzeSceneBody;
      if (!imageBase64 || typeof imageBase64 !== "string") {
        res.status(400).json({ error: "Please provide a scene image to analyze." });
        return;
      }
      const safeMime = mimeType && ALLOWED_IMAGE_MIMES.has(mimeType) ? mimeType : "image/jpeg";
      const ai = createGeminiClient();

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: imageBase64,
              },
            },
            {
              text:
                "You are an analog lo-fi beat producer scoring a scene photo for a study soundtrack studio. " +
                "Inspect the lighting, atmosphere, weather, and setting in this image and return a musical preset. " +
                `Choose moodId strictly from: ${VALID_MOOD_IDS.join(", ")}. ` +
                `Choose 2 to 4 instrument IDs strictly from: ${VALID_INSTRUMENT_IDS.join(", ")}. ` +
                "Choose a study-friendly BPM integer between 64 and 112. " +
                "Also recommend ambient foley mix levels (0 to 70 integers) for rain, vinyl crackle, cafe murmur, fireplace, night wind, and soft keyboard keys that match the scene.",
            },
          ],
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description: "An evocative 2 to 4 word soundtrack title matching the photograph.",
              },
              moodId: {
                type: Type.STRING,
                description: "One of the valid mood IDs.",
              },
              bpm: {
                type: Type.INTEGER,
                description: "Tempo in BPM between 64 and 112.",
              },
              instruments: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "2 to 4 matching instrument IDs.",
              },
              sceneCaption: {
                type: Type.STRING,
                description: "One concise atmospheric sentence describing the scene for music generation.",
              },
              suggestedFoley: {
                type: Type.OBJECT,
                properties: {
                  rain: { type: Type.INTEGER },
                  vinyl: { type: Type.INTEGER },
                  cafe: { type: Type.INTEGER },
                  fireplace: { type: Type.INTEGER },
                  nightWind: { type: Type.INTEGER },
                  softKeys: { type: Type.INTEGER },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText) as {
        title?: string;
        moodId?: string;
        bpm?: number;
        instruments?: string[];
        sceneCaption?: string;
        suggestedFoley?: {
          rain?: number;
          vinyl?: number;
          cafe?: number;
          fireplace?: number;
          nightWind?: number;
          softKeys?: number;
        };
      };

      const safeMoodId = VALID_MOOD_IDS.includes(parsed.moodId ?? "")
        ? (parsed.moodId as string)
        : "midnight-study";
      const safeBpm = Math.max(60, Math.min(120, Math.round(Number(parsed.bpm) || 76)));
      const safeInstruments = (Array.isArray(parsed.instruments) ? parsed.instruments : [])
        .filter((id) => VALID_INSTRUMENT_IDS.includes(id))
        .slice(0, 4);

      const clampFoley = (n?: number, fallback = 0) => Math.max(0, Math.min(80, Math.round(Number(n) || fallback)));

      res.json({
        title: (parsed.title || "Midnight Tape Sketch").trim(),
        moodId: safeMoodId,
        bpm: safeBpm,
        instruments: safeInstruments.length > 0 ? safeInstruments : ["rhodes", "dusty-drums", "upright-bass"],
        sceneCaption: (parsed.sceneCaption || "Warm late-night atmosphere scored on analog magnetic tape.").trim(),
        suggestedFoley: {
          rain: clampFoley(parsed.suggestedFoley?.rain, 20),
          vinyl: clampFoley(parsed.suggestedFoley?.vinyl, 32),
          cafe: clampFoley(parsed.suggestedFoley?.cafe, 0),
          fireplace: clampFoley(parsed.suggestedFoley?.fireplace, 0),
          nightWind: clampFoley(parsed.suggestedFoley?.nightWind, 0),
          softKeys: clampFoley(parsed.suggestedFoley?.softKeys, 0),
        },
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post("/api/generate-cover", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as GenerateCoverBody;
      const title = (body.title || "Midnight Tape").trim();
      const moodLabel = (body.moodLabel || "Midnight Study").trim();
      const instruments = Array.isArray(body.instruments) ? body.instruments.slice(0, 4).join(", ") : "Rhodes electric piano";
      const sceneCaption = (body.sceneCaption || "").trim();

      const prompt = [
        "Square 1:1 vinyl album cover art photograph for an analog lo-fi study beat release.",
        `Atmosphere and mood: ${moodLabel}, evoked by "${title}".`,
        sceneCaption ? `Visual scene inspiration: ${sceneCaption}` : "",
        `Musical warmth inspired by ${instruments}.`,
        "Aesthetic: moody dark charcoal shadows, warm tungsten amber light highlights, tactile 35mm Leica film grain, shallow depth of field, cozy editorial still life or nocturnal urban window framing.",
        "Strictly NO text, NO typography, NO letters, NO logos, and NO watermarks anywhere in the image.",
      ]
        .filter(Boolean)
        .join(" ");

      const ai = createGeminiClient();
      const response = await ai.models.generateContent({
        model: "gemini-3.1-flash-lite-image",
        contents: {
          parts: [{ text: prompt }],
        },
        config: {
          imageConfig: {
            aspectRatio: "1:1",
          },
        },
      });

      let coverDataUrl = "";
      let mimeType = "image/png";
      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          mimeType = part.inlineData.mimeType ?? "image/png";
          coverDataUrl = `data:${mimeType};base64,${part.inlineData.data}`;
          break;
        }
      }

      if (!coverDataUrl) {
        res.status(502).json({ error: "Cover art model did not return an image. Try regenerating." });
        return;
      }

      res.json({ coverDataUrl, mimeType });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post("/api/generate-music", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as GenerateMusicBody;
      const lengthMode = body.lengthMode === "pro" ? "pro" : "clip";
      const model = lengthMode === "pro" ? "lyria-3-pro-preview" : "lyria-3-clip-preview";
      const bpm = Math.max(58, Math.min(130, Math.round(Number(body.bpm) || 76)));
      const moodLabel = (body.moodLabel || "Midnight Study").trim();
      const moodCue = (body.moodCue || "warm analog lo-fi chillhop with tape saturation and soft Rhodes harmonics").trim();
      const instrumentList =
        Array.isArray(body.instruments) && body.instruments.length > 0
          ? body.instruments.map((s) => String(s).trim()).filter(Boolean).join(", ")
          : "warm Rhodes electric piano, dusty boom-bap drums, deep upright bass";
      const customPrompt = (body.customPrompt || "").trim();
      const instrumentalOnly = body.instrumentalOnly !== false;
      const variationIndex = Number(body.variationIndex) || 0;

      const structureDirective =
        lengthMode === "clip"
          ? "Compose a cohesive, seamless 30-second lo-fi study loop with steady groove, consistent harmonic pocket, and clean turnaround suitable for continuous looping."
          : "Compose a rich, full-length royalty-free lo-fi study soundtrack with gentle dynamic progression, relaxed intro, steady hypnotic main groove, subtle melodic variations, and a warm tape-faded outro.";

      const vocalDirective = instrumentalOnly
        ? "Strictly instrumental only with no vocals, no lyrics, and no singing."
        : "Allow subtle wordless atmospheric vocal chops or airy hums if fitting, keeping the mix unobtrusive for focus.";

      const promptParts = [
        structureDirective,
        `Mood and aesthetic: ${moodLabel} — ${moodCue}.`,
        `Tempo: ${bpm} BPM with relaxed analog pocket and subtle swing.`,
        `Featured instrumentation: ${instrumentList}.`,
        "Production aesthetic: warm magnetic tape saturation, soft high-frequency roll-off, intimate room depth, cozy stereo width, zero harsh transients.",
        vocalDirective,
      ];

      if (variationIndex && VARIATION_CUES[variationIndex]) {
        promptParts.push(VARIATION_CUES[variationIndex]);
      }

      if (customPrompt) {
        promptParts.push(`Creator direction: ${customPrompt}`);
      }

      if (body.sceneImage?.base64) {
        promptParts.push(
          "Let the attached scene photograph guide the emotional color, lighting mood, and acoustic ambience of this composition."
        );
      }

      const fullPrompt = promptParts.join(" ");
      const ai = createGeminiClient();

      const contents =
        body.sceneImage?.base64 && ALLOWED_IMAGE_MIMES.has(body.sceneImage.mimeType)
          ? {
              parts: [
                { text: fullPrompt },
                {
                  inlineData: {
                    data: body.sceneImage.base64,
                    mimeType: body.sceneImage.mimeType,
                  },
                },
              ],
            }
          : fullPrompt;

      const stream = await ai.models.generateContentStream({
        model,
        contents,
      });

      const audioChunks: Buffer[] = [];
      let notesText = "";
      let mimeType = "audio/mpeg";

      for await (const chunk of stream) {
        const parts = chunk.candidates?.[0]?.content?.parts;
        if (!parts) continue;
        for (const part of parts) {
          if (part.inlineData?.data) {
            if (audioChunks.length === 0 && part.inlineData.mimeType) {
              mimeType = part.inlineData.mimeType;
            }
            audioChunks.push(Buffer.from(part.inlineData.data, "base64"));
          }
          if (part.text) {
            notesText += part.text;
          }
        }
      }

      if (audioChunks.length === 0) {
        res.status(502).json({
          error: "Lyria returned an empty audio stream. Try adjusting your prompt or retrying in a moment.",
        });
        return;
      }

      const audioBase64 = Buffer.concat(audioChunks).toString("base64");
      const audioDataUrl = `data:${mimeType};base64,${audioBase64}`;

      res.json({
        audioDataUrl,
        mimeType,
        notesText: notesText.trim(),
        modelUsed: model,
        promptUsed: fullPrompt,
        title: (body.titleHint || `${moodLabel} Tape ${bpm}`).trim(),
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`AmberReel studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start AmberReel server:", err);
  process.exit(1);
});
