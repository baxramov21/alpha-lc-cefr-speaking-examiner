import { NextRequest, NextResponse } from 'next/server';
import { cleanJsonResponse, generateWithRetry } from '@/lib/gemini';
import { getModelConfig } from '@/lib/modelHelper';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function buildIeltsPdfExtractionPrompt(): string {
  return `
You are an expert IELTS Speaking Exam Parser. I am providing you with an IELTS Speaking PDF document (which may contain one full speaking test, multiple tests, or a topic/cue-card question bank).

Your task is to extract ONLY actual candidate-facing speaking prompts and structure them cleanly into Part 1, Part 2, and Part 3 questions.

### CRITICAL EXTRACTION RULES:
1. **STRIP EXAMINER PROCEDURAL SCRIPT / BOILERPLATE**:
   - DO NOT extract examiner greetings, ID checks, or transitional scripts such as:
     - "Good morning/afternoon. My name is... Can I see your identification, please?"
     - "Now, in this first part, I'd like to ask you some questions about yourself."
     - "Let's talk about..." / "Let's move on to talk about..." (Use these ONLY to determine the \`topic\` name, NOT as a question!)
     - "Now, I'm going to give you a topic and I'd like you to talk about it for one to two minutes. Before you talk, you'll have one minute to think..."
     - "Can I have the booklet and pencil/paper back, please?"
     - "We've been talking about... and I'd like to discuss with you one or two more general questions related to this."
     - "Thank you. That is the end of the speaking test."
2. **NO HTML TAGS**: Output clean plain text only (use \`\\n\` for line breaks inside Part 2 Cue Cards).
3. **PART 1 (Introduction & Interview — \`part: "part1"\`)**:
   - Extract EVERY Part 1 question as a **separate** object in the \`questions\` array.
   - Set \`question_type: "standard"\`, \`prep_seconds: 5\`, \`speak_seconds: 25\`.
   - Set \`topic\` to the specific everyday sub-topic of that question frame (e.g., \`"Hometown"\`, \`"Work or Studies"\`, \`"Accommodation"\`, \`"Music"\`, \`"Weather"\`) — NEVER set \`topic\` to generic labels like \`"Part 1"\` or \`"Interview"\`.
   - Ignore optional examiner hints like "(Why? / Why not?)" or merge them naturally onto the end of the question (e.g., "Do you prefer mornings or evenings? Why?").
4. **PART 2 (Individual Long Turn / Cue Card — \`part: "part2"\`)**:
   - Combine the entire Cue Card into **ONE** single object per Cue Card:
     - Line 1: The main prompt (e.g., \`"Describe a memorable journey you have made."\`)
     - Following lines: \`"You should say:"\` followed by each bullet point prefixed with \`"- "\`, and the final rounding-off prompt (e.g., \`"and explain why this journey was so memorable to you."\`), separated by \`\\n\`.
   - Do NOT include brief post-Part-2 rounding-off checks if better treated as transitions, or if there are 1-2 short rounding-off questions clearly printed below the box, you may skip them so Part 2 remains strictly the Cue Card long turn.
   - Set \`question_type: "standard"\`, \`prep_seconds: 60\`, \`speak_seconds: 120\`.
   - Set \`topic\` to a concise 2–4 word canonical topic name representing this Cue Card (e.g., \`"Memorable Journey"\`, \`"Helpful Person"\`, \`"Traditional Festival"\`).
5. **PART 3 (Two-Way Abstract Discussion — \`part: "part3"\`)**:
   - Extract EVERY Part 3 discussion question as a **SEPARATE** object in the \`questions\` array. NEVER merge multiple Part 3 questions into a single text block!
   - Set \`question_type: "standard"\` (IELTS Part 3 is NOT a FOR/AGAINST table debate), \`prep_seconds: 5\`, \`speak_seconds: 45\`.
   - **CRITICAL TOPIC LINKING (IGNORE PART 3 SUB-HEADINGS)**:
     - Official IELTS PDFs (such as Cambridge books) often print bold sub-headings inside Part 3 (e.g., "Discussion topics: Children and reading / Electronic books"). **DO NOT** use those sub-headings as separate \`topic\` names!
     - Every Part 3 question paired with a Part 2 Cue Card MUST have the **EXACT CHARACTER-FOR-CHARACTER SAME \`topic\` string** as that Part 2 Cue Card (e.g., \`"Memorable Journey"\`), because in real IELTS Part 3 always continues Part 2's topic while Part 1 covers separate everyday sub-topics.

### OUTPUT JSON SCHEMA:
Return ONLY a raw, valid JSON object matching this exact structure (NO markdown code blocks like \`\`\`json):
{
  "questions": [
    {
      "part": "part1",
      "question_type": "standard",
      "topic": "Hometown",
      "text": "What do you like most about your hometown?",
      "prep_seconds": 5,
      "speak_seconds": 25
    },
    {
      "part": "part2",
      "question_type": "standard",
      "topic": "Memorable Journey",
      "text": "Describe a memorable journey you have made.\\nYou should say:\\n- where you went\\n- how you travelled\\n- who you went with\\nand explain why this journey was so memorable to you.",
      "prep_seconds": 60,
      "speak_seconds": 120
    },
    {
      "part": "part3",
      "question_type": "standard",
      "topic": "Memorable Journey",
      "text": "Why do some people prefer travelling alone rather than in a group?",
      "prep_seconds": 5,
      "speak_seconds": 45
    }
  ]
}
`;
}

function buildCefrPdfExtractionPrompt(): string {
  return `
You are an expert UZBMB (Multilevel CEFR) Speaking Exam Parser. Extract all speaking prompts from the provided PDF into our structured JSON schema.

RULES:
1. Output plain text only (no HTML tags).
2. Categorize each prompt accurately:
   - \`"part1"\`: Individual short personal questions (\`question_type: "standard"\`, \`prep_seconds: 5\`, \`speak_seconds: 30\`).
   - \`"part1_2"\`: Visual/picture comparison task containing 3 sub-questions joined by \`\\n\` (\`question_type: "image"\`, \`prep_seconds: 30\`, \`speak_seconds: 45\`).
   - \`"part2"\`: Cue card / topic presentation (\`question_type: "standard"\`, \`prep_seconds: 60\`, \`speak_seconds: 120\`).
   - \`"part3"\`: Argumentative debate prompt (\`question_type: "debate"\`, \`prep_seconds: 60\`, \`speak_seconds: 120\`), extracting any FOR and AGAINST bullet points into \`table_data: { "forPoints": [...], "againstPoints": [...] }\`.
3. Return ONLY a raw JSON object (no markdown formatting):
{
  "questions": [
    {
      "part": "part1",
      "question_type": "standard",
      "topic": "Friends",
      "text": "How often do you meet with your friends?",
      "prep_seconds": 5,
      "speak_seconds": 30
    }
  ]
}
`;
}

export async function POST(req: NextRequest) {
  try {
    const config = await getModelConfig();
    const activeKeys = config.gemini_api_keys?.filter((k) => k.enabled).map((k) => k.key) || [];

    if (!activeKeys.length && !process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        { error: 'No enabled Gemini API keys found. Please add or enable an API key in Admin Settings.' },
        { status: 500 }
      );
    }

    const formData = await req.formData();
    const file = formData.get('file');
    const programme = ((formData.get('programme') as string) || 'IELTS').toUpperCase() === 'CEFR' ? 'CEFR' : 'IELTS';

    if (!file || !(file instanceof Blob) || file.size === 0) {
      return NextResponse.json({ error: 'Missing or empty PDF file.' }, { status: 400 });
    }

    // Guard against huge unsliced PDFs overwhelming serverless memory
    if (file.size > 15 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'PDF slice exceeds 15 MB. Please specify a smaller page range (e.g., 10-15).' },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const base64Pdf = buffer.toString('base64');

    const prompt = programme === 'IELTS' ? buildIeltsPdfExtractionPrompt() : buildCefrPdfExtractionPrompt();

    const result = await generateWithRetry(
      config.final_model || 'gemini-1.5-flash',
      [
        prompt,
        {
          inlineData: {
            data: base64Pdf,
            mimeType: 'application/pdf',
          },
        },
      ],
      activeKeys,
      2,
      2500,
      { temperature: 0.2 }
    );

    const rawText = result.response.text();
    const parsed = cleanJsonResponse(rawText);
    const rawQuestions: any[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.questions) ? parsed.questions : [];

    const allowedParts = new Set(['part1', 'part1_2', 'part2', 'part3']);
    const normalizedQuestions = rawQuestions
      .map((q: any) => {
        const rawPart = String(q.part || 'part1').toLowerCase().trim();
        let part = allowedParts.has(rawPart) ? rawPart : 'part1';
        if (programme === 'IELTS' && part === 'part1_2') {
          part = 'part1';
        }

        let questionType = String(q.question_type || 'standard').toLowerCase();
        if (programme === 'IELTS') {
          questionType = 'standard';
        } else if (part === 'part1_2') {
          questionType = 'image';
        } else if (part === 'part3') {
          questionType = 'debate';
        } else if (!['standard', 'image', 'debate'].includes(questionType)) {
          questionType = 'standard';
        }

        const defaultPrep =
          programme === 'IELTS'
            ? part === 'part2'
              ? 60
              : 5
            : part === 'part1'
              ? 5
              : part === 'part1_2'
                ? 30
                : 60;

        const defaultSpeak =
          programme === 'IELTS'
            ? part === 'part1'
              ? 25
              : part === 'part2'
                ? 120
                : 45
            : part === 'part1'
              ? 30
              : part === 'part1_2'
                ? 45
                : 120;

        const text = String(q.text || q.question_text || '').trim();
        const topic = String(q.topic || 'General').trim();

        return {
          part,
          question_type: questionType,
          topic,
          text,
          prep_seconds: typeof q.prep_seconds === 'number' && q.prep_seconds >= 0 ? q.prep_seconds : defaultPrep,
          speak_seconds: typeof q.speak_seconds === 'number' && q.speak_seconds > 0 ? q.speak_seconds : defaultSpeak,
          table_data:
            programme === 'CEFR' && part === 'part3'
              ? {
                  forPoints: Array.isArray(q.table_data?.forPoints) ? q.table_data.forPoints : [],
                  againstPoints: Array.isArray(q.table_data?.againstPoints) ? q.table_data.againstPoints : [],
                }
              : null,
          programme,
        };
      })
      .filter((q) => q.text.length > 3);

    // Deterministic IELTS Part 2 -> Part 3 sequential topic lock:
    // Whenever Part 3 questions immediately follow a Part 2 Cue Card in the same extracted test block,
    // lock their topic to that Part 2 Cue Card's topic (even if the PDF had Part 3 sub-headings).
    if (programme === 'IELTS') {
      const allPart2Topics = new Set(
        normalizedQuestions
          .filter((q) => q.part === 'part2' && q.topic)
          .map((q) => q.topic.toLowerCase())
      );
      let activePart2Topic: string | null = null;

      for (const q of normalizedQuestions) {
        if (q.part === 'part1') {
          // A new Part 1 block starts a new full test, resetting the sequential Part 2 tracker
          activePart2Topic = null;
        } else if (q.part === 'part2') {
          activePart2Topic = q.topic;
        } else if (q.part === 'part3' && activePart2Topic) {
          if (!allPart2Topics.has(q.topic.toLowerCase())) {
            q.topic = activePart2Topic;
          }
        }
      }
    }

    if (normalizedQuestions.length === 0) {
      return NextResponse.json(
        { error: 'No speaking questions were detected on the selected PDF pages. Check the page range and try again.' },
        { status: 422 }
      );
    }

    return NextResponse.json({ questions: normalizedQuestions }, { status: 200 });
  } catch (error: any) {
    console.error('Error parsing speaking PDF:', error);
    const isQuota = error?.message?.includes('429') || error?.message?.includes('Quota');
    return NextResponse.json(
      { error: error?.message || 'Failed to parse PDF with AI.' },
      { status: isQuota ? 429 : 500 }
    );
  }
}
