import { GoogleGenAI, Type } from "@google/genai";
import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { getLocalFallbackPassage } from "./serverLocalPassage";

dotenv.config();

// Initialize Express
const app = express();
const PORT = 3000;

// Middleware for parsing JSON
app.use(express.json());

// Initialize Gemini API client
const apiKey = process.env.GEMINI_API_KEY;
let ai: GoogleGenAI | null = null;

if (apiKey) {
  ai = new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
} else {
  console.warn("WARNING: GEMINI_API_KEY is not defined in the environment. AI-powered dynamic passages will fail to load.");
}

// ---------------------- API ROUTES ----------------------

// Dynamic passage generator endpoint using gemini-3.5-flash
app.post("/api/generate-passage", async (req, res) => {
  const { id, title, cefr, theme } = req.body;

  if (!id || !title || !cefr || !theme) {
    return res.status(400).json({ error: "Missing required fields: id, title, cefr, theme" });
  }

  if (!ai) {
    console.log(`[Fallback] Gemini client not initialized. Generating high-quality local fallback for passage ID ${id}: "${title}"`);
    try {
      const fallbackData = getLocalFallbackPassage(Number(id), title, cefr, theme);
      return res.json(fallbackData);
    } catch (fallbackErr: any) {
      console.error("Local fallback failed:", fallbackErr);
      return res.status(500).json({ error: "Local generation failed" });
    }
  }

  try {
    const prompt = `Please retrieve and output the EXACT, AUTHENTIC text, vocabulary, and questions for "Reading Passage ${id}" (catalog title: "${title}") from the actual book "100 Reading Passages for YDS, YÖKDİL, YKS-DİL" by Ahmet Akın, İsmail Turasan, and other authors.

Do NOT write a fictional or generated story. You must search the web using your Google Search tool to find the real, published reading passage from this book.

Passage Details:
- Passage Number (ID): ${id}
- Catalog Title: "${title}"
- CEFR Difficulty Level: ${cefr}
- Grammar/Lexical Theme: "${theme}"

For example:
- Reading Passage 3 on page 71 starts with: "Do you know what is happening around the world these days?..." and discusses nuclear fusion, Guinea Worm parasite, autism, and seawater purification.
- Reading Passage 4 on page 72 is about India: "Everybody knows that India is a huge country..."
- Reading Passage 5 on page 74 is about Interrail Pass: "An Interrail Pass is a type of train ticket..."
- Reading Passage 6 on page 76 is about Sign Language: "Sign language is a language for deaf people..."
- Reading Passage 7 on page 78 is about Running/Fitness: "Are you planning to get fit? Never buy an exercise bike..."
- Reading Passage 8 on page 80 is about My Father's Business Trip: "Yesterday was great for me because my father was back home..."
- Reading Passage 9 on page 82 is about Windsor Castle and Doll's House: "Our last trip was to Windsor Castle..."
- Reading Passage 10 on page 84 is about Ancient Egypt: "The ancient Egyptian civilization lasted for more than 3000 years..."
- ...and so on for all 100 passages from the book.

INSTRUCTIONS:
1. paragraphs: Retrieve the exact, unmodified paragraphs of Reading Passage ${id} as printed in the book.
2. vocabulary: Define EXACTLY 10 academic vocabulary words from the text with their exact Turkish meanings as they are given in the book's vocabulary list.
3. questions: Formulate EXACTLY 5 multiple-choice reading comprehension questions from the book, with exactly 3 options named "A) ...", "B) ...", "C) ...", and the correct answer.
4. exercises: Formulate EXACTLY 5 multiple-choice vocabulary/grammar exercises from the book, with exactly 3 options named "A) ...", "B) ...", "C) ...", the correct answer, and a helpful Turkish explanation of why that option is correct.`;

    console.log(`Searching and generating authentic passage ID ${id}: "${title}" with CEFR ${cefr}...`);

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction: "You are an expert English language assessment developer and transcriber specializing in the book '100 Reading Passages for YDS, YÖKDİL, YKS-DİL' by Ahmet Akın, İsmail Turasan, and other authors from Akın Dil Eğitim. Your absolute goal is to find, retrieve, and transcribe the authentic paragraphs, vocabulary, and questions of the exact passage requested from the book. You MUST use your search tool to lookup the real book text. Never generate fake or fictional text.",
        tools: [{ googleSearch: {} }],
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.INTEGER },
            title: { type: Type.STRING },
            cefr: { type: Type.STRING, description: "Must be 'A1', 'A2', 'B1', 'B2', or 'C1'" },
            theme: { type: Type.STRING },
            paragraphs: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            },
            vocabulary: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  meaning: { type: Type.STRING, description: "Precise Turkish meaning as printed in the book's vocabulary lists" },
                  partOfSpeech: { type: Type.STRING, description: "'n', 'v', 'adj', 'adv', 'phr. v', or 'prep'" },
                  definition: { type: Type.STRING },
                  exampleSentence: { type: Type.STRING }
                },
                required: ["term", "meaning", "partOfSpeech", "definition", "exampleSentence"]
              }
            },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.INTEGER },
                  question: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING }
                  },
                  answer: { type: Type.STRING, description: "Must be 'A', 'B', or 'C'" }
                },
                required: ["id", "question", "options", "answer"]
              }
            },
            exercises: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.INTEGER },
                  question: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING }
                  },
                  answer: { type: Type.STRING, description: "Must be 'A', 'B', or 'C'" },
                  explanation: { type: Type.STRING, description: "Helpful Turkish explanation of the answer" }
                },
                required: ["id", "question", "options", "answer", "explanation"]
              }
            }
          },
          required: ["id", "title", "cefr", "theme", "paragraphs", "vocabulary", "questions", "exercises"]
        }
      }
    });

    const jsonText = response.text?.trim() || "";
    const generatedData = JSON.parse(jsonText);
    
    // Ensure the ID is what the user asked for
    generatedData.id = id;

    res.json(generatedData);
  } catch (error: any) {
    console.error("Error generating passage with Gemini, falling back to local generation:", error);
    try {
      const fallbackData = getLocalFallbackPassage(Number(id), title, cefr, theme);
      res.json(fallbackData);
    } catch (fallbackErr: any) {
      console.error("Local fallback failed after Gemini error:", fallbackErr);
      res.status(500).json({ 
        error: "Failed to generate reading passage.", 
        details: error.message || error 
      });
    }
  }
});

// ---------------------- FRONTEND ROUTING ----------------------

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    // Development mode: Vite middleware
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Production mode: Serve static dist folder
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Express server running on http://localhost:${PORT} in ${process.env.NODE_ENV || 'development'} mode`);
  });
}

startServer();
