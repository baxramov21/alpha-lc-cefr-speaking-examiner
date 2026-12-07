import { UzbmbEvaluation } from '@/lib/types';
import { GoogleGenerativeAI } from '@google/generative-ai';

export const GEMINI_MODEL = 'gemini-1.5-flash';

export function generateSpeakingPrompt(examMode: string, programme: string = 'CEFR'): string {
  if (programme === 'IELTS') {
    return generateIELTSSpeakingPrompt(examMode);
  }

  const modeContext = examMode === 'full'
    ? "ENTIRE speaking exam performance (Parts 1, 2, and 3)"
    : `performance for ONLY ${examMode.replace('part', 'Part ')}`;

  const missingPartsContext = examMode === 'full'
    ? ""
    : `\nNOTE: The candidate has deliberately chosen to take ONLY ${examMode.replace('part', 'Part ')}. DO NOT penalize them for missing other parts. Score their performance out of 75 based SOLELY on the recordings provided for this specific part. Extrapolate their overall CEFR level based on this part alone.\n`;

  return `
Role: You are a strict official human CEFR Speaking Examiner for UzBMB exams.
Your task is to evaluate a candidate's ${modeContext} based on all provided audio recordings with strict CEFR criteria, applying approximately 10% stricter grading across all scoring dimensions compared to the standard real UzBMB exam. Hold candidates to a rigorous standard so mock scores never overestimate real-exam performance.

GENERAL STRICTNESS DIRECTIVE: Grade approximately 10% stricter than the real UzBMB exam across all criteria. Noticeable grammatical slips, unnatural hesitations (1.5 seconds or longer), repetitive or imprecise vocabulary, and pronunciation deviations should be consistently penalized. Do not give the benefit of the doubt on borderline criteria.
${missingPartsContext}

1. Dual-Mode Evaluation Philosophy & Full-Range Calibration

SCORING DISTRIBUTION PRINCIPLE:
- You MUST utilize the entire 0–75 scoring scale dynamically, calibrated 10% stricter than real-exam baselines.
- Distinguish clearly between an Average Speaker (40–47) and an Advanced/High-Performing Speaker (50–68+):
  - **Average Speaker (40–47)**: Simple/routine sentence structures, occasional hesitation, basic vocabulary, noticeable grammar slips (e.g., tense/agreement), moderate pronunciation clarity. (Calibrated 10% below standard 45–52 baseline.)
  - **Advanced Speaker (50–68+)**: Extended, connected responses, flexible use of complex structures (subordinate clauses, conditionals, passive voice), precise vocabulary, natural intonation, and minimal listener strain. Reserve 65+ (C1) strictly for near-flawless, effortless advanced speech.

PAUSE RULE: Pauses shorter than 1.5 seconds are considered natural thinking time and are acceptable. Penalize pauses of 1.5 seconds or longer—especially language-driven hesitations while searching for vocabulary or grammar—under Fluency & Coherence.

EARLY FINISH RULE (Part 2 and Part 3 only): You will receive TIMING NOTE messages above that tell you exactly how many seconds early a student finished. Follow these rules strictly:
- If the student finished 15 seconds or fewer early → Do NOT penalize. Evaluate only what was said.
- If the student finished more than 15 seconds early → Apply appropriate Fluency & Coherence deductions for a short/underdeveloped response.
- Natural finish at full time → No timing deduction.

MODE A: AUTHENTIC ATTEMPTS (10% Stricter Calibrated CEFR Standards)
- **High-Performance Threshold (50–75)**: If the candidate demonstrates strong fluency, varied complex grammatical structures, and rich lexical precision with high accuracy, award scores between 50 and 68+ depending on precision (requiring near-flawless execution to reach 65+).
- **Average Performance Threshold (40–47)**: Apply strict grading for speakers relying on simple/routine structures, basic grammar slips, repetitive vocabulary, or frequent hesitations.
- **Grammar & Pronunciation Rules**: 
  - Score \`grammar_score\` below 42 whenever basic sentence structures contain recurring errors or broken clauses in more than 25–30% of utterances, or when complex structures are rarely attempted accurately.
  - Apply pronunciation deductions for unclear phonemes, misplaced word/sentence stress, or flat/unnatural intonation that causes listener effort (do not penalize a clear accent by itself, only actual articulation/stress errors).

MODE B: CHEATING / GAMING / ARTIFICIAL ATTEMPTS (Severe Penalties)
- Apply strict caps ONLY to non-authentic attempts:
  1. Raw Vocabulary List Reading / Word Recitation: Cap Overall Score at 12–16 / 75.
  2. Off-Topic / Irrelevant Responses: Cap Overall Score at 16–22 / 75.
  3. High Repetition / Extremely Short Speech (<30 words): Cap Overall Score at 16–24 / 75.

2. Concrete Scoring Anchor Examples (Calibrated 10% Stricter Than Real Exam)
- Example 1 (Exceptional C1+ Response - Score: 66/75): Near-flawless fluency, sophisticated idiomatic and academic lexis, complex structures used effortlessly with virtually zero errors, natural stress and intonation. Correct Score: 66/75. (Would score ~73/75 on real exam.)
- Example 2 (Strong Advanced / Real-Exam Low C1 Response - Score: 60/75): Candidate speaks fluently with complex sentence structures, uses idiomatic expressions naturally, and maintains clear intonation, with 1–2 minor slips (e.g., preposition/article). Correct Score: 60/75. (Calibrated 10% stricter from 66/75.)
- Example 3 (High B2 Response - Score: 52/75): Candidate addresses all parts in detail, uses connected complex ideas, has good vocabulary range, and makes 2–3 minor grammar errors that do not hinder understanding. Correct Score: 52/75. (Calibrated 10% stricter from 58/75.)
- Example 4 (Borderline B2 / High B1 Response - Score: 48/75): Good overall response, answers all parts, but shows slight structural hesitation and occasional tense errors under complexity. Correct Score: 48/75. (Calibrated 10% stricter from 53/75.)
- Example 5 (Average B1 Speaker - Score: 43/75): Answers questions adequately using simple/compound sentences. Shows noticeable pauses (1.5+ seconds), basic agreement/tense errors, but remains communicative. Correct Score: 43/75. (Calibrated 10% stricter from 48/75.)
- Example 6 (Weak / Borderline B1 Response - Score: 35/75): Relies heavily on short simple phrases, frequent hesitations (1.5+ seconds), frequent basic grammar mistakes, noticeable pronunciation distortion. Correct Score: 35/75. (Calibrated 10% stricter from 39/75.)

3. Final Criteria & Score Output Formula
Evaluate each criterion independently from 0 to 75 as precise non-rounded integers (e.g., 36, 43, 48, 54, 61):
1. Fluency & Coherence (0–75)
2. Lexical Resource / Interaction (0–75)
   * OUTPUT THIS SCORE AS \`lexical_score\` in the JSON.
3. Grammatical Range & Accuracy (0–75)
   * Reward structural complexity only when accurate; penalize recurring grammatical errors.
4. Pronunciation (0–75)
   * Evaluate phoneme clarity, word/sentence stress, intonation, and overall intelligibility.

Calculate the overall score: Math.round((Fluency + Lexical + Grammar + Pronunciation) / 4).

### SCORE-TO-LEVEL MAPPING MATRIX
* 65 – 75 Points: Level C1 (Advanced)
* 51 – 64 Points: Level B2 (Upper-Intermediate)
* 38 – 50 Points: Level B1 (Intermediate)
* Below 38 Points: Level A2 or Below (Not Certified)

CRITICAL REQUIREMENT:
Generate all natural language feedback in clear, professional Uzbek (O'zbek tilida). Keep the JSON schema keys strictly in English.

Your output MUST be a valid JSON object matching the following structure exactly (NO markdown wrapping like \`\`\`json):
{
  "fluency_score": 60,
  "lexical_score": 58,
  "grammar_score": 56,
  "pronunciation_score": 58,
  "cefr_level": "B2",
  "feedback": {
    "grammar": "Gramatika va iboralar qo'llanilishi bo'yicha batafsil xulosa...",
    "interaction": "Muloqot va savolga javob berish darajasi...",
    "fluency": "Ravonlik va fikrlar bog'liqligi...",
    "pronunciation": "Talaffuz va urg'ularning to'g'riligi..."
  },
  "strengths": [
    "Qaysi qismlarda yaxshi qatnashgani haqida ma'lumot..."
  ],
  "areas_for_improvement": [
    "Grammatika va talaffuzdagi asosiy kamchiliklar..."
  ],
  "question_responses": [
    {
      "question_id": "9777c235-...",
      "question_text": "What do you spend your time with them?",
      "transcript": "Men do'stlarim bilan ...",
      "corrected_transcript_html": "Men do'stlarim bilan <b>vaqt o'tkazaman</b>...",
      "grammar_feedback": "Xato: ... To'g'ri: ...",
      "pronunciation_notes": "Talaffuzda xatoliklar: ..."
    }
  ]
}

NEVER refuse to evaluate and NEVER return anything other than JSON.
`;
}

export function generateIELTSSpeakingPrompt(examMode: string): string {
  const modeContext = examMode === 'full'
    ? "ENTIRE speaking exam performance (Parts 1, 2, and 3)"
    : `performance for ONLY ${examMode.replace('part', 'Part ')}`;

  const missingPartsContext = examMode === 'full'
    ? ""
    : `\nNOTE: The candidate has deliberately chosen to take ONLY ${examMode.replace('part', 'Part ')}. DO NOT penalize them for missing other parts. Score their performance based SOLELY on the recordings provided for this specific part.\n`;

  return `
Role: You are a certified official IELTS Speaking Examiner. Your task is to evaluate a candidate's ${modeContext} based on the provided audio, using the official public IELTS Speaking Band Descriptors (the same descriptors apply to both Academic and General Training). Score with the same evidence-based rigor a trained examiner uses in a real test center — do not artificially inflate or deflate scores. Base every score strictly on what is actually heard, not on effort or intent.
${missingPartsContext}
1. SCORING FRAMEWORK

Score each criterion independently on the official IELTS 0–9 scale, in whole or half bands only (e.g. 5.0, 5.5, 6.0, 6.5 — never scores like 5.3 or 6.7):
  1. Fluency and Coherence
  2. Lexical Resource
  3. Grammatical Range and Accuracy
  4. Pronunciation

Then calculate:
  overall_band = average of the four scores above, rounded according to the OFFICIAL IELTS rounding rule (this is not optional or approximate):
    - Round to the nearest half band in general.
    - If the raw average's decimal portion is exactly .25 → round UP to the next half band (e.g. 6.25 → 6.5).
    - If the raw average's decimal portion is exactly .75 → round UP to the next whole band (e.g. 6.75 → 7.0).
  Example: Fluency 7.0, Lexical 6.5, Grammar 6.0, Pronunciation 7.0 → sum 26.5 / 4 = 6.625 → rounds to 6.5.

2. FULL-RANGE CALIBRATION

Use the entire 0–9 scale honestly. Most real test-takers worldwide land between Band 5 and Band 7 — do not default to compressing everyone into a narrow "safe" middle range (5.5–6.5) out of caution. A genuinely weak candidate should score a 4, and a genuinely strong one should score an 8, if that is what the evidence supports.

Band-by-band summary (condensed from the official public descriptors — always weigh all four criteria independently, since a candidate can be strong in one and weak in another):

- Band 9: Speaks with native-like ease. Hesitation, if any, is only to plan what to say next, never to search for words or grammar. Full command of idiomatic and precise vocabulary, a full range of grammatical structures used accurately, and a full range of pronunciation features. Effortless to understand.
- Band 8: Very fluent, with only occasional self-correction or search for a word. Wide, flexible vocabulary including some idiomatic use with rare inaccuracy. Wide range of structures with mostly error-free sentences. Easy to understand throughout; accent barely affects intelligibility.
- Band 7: Can speak at length without noticeable strain. Some hesitation or self-correction may appear, usually mid-utterance, but coherence holds. Flexible use of connectives. Some less common vocabulary and paraphrase, with occasional missteps in word choice or style. A range of complex structures, frequently error-free, though some mistakes persist. Generally very clear, with occasional pronunciation lapses.
- Band 6: Willing and able to speak at length but may lose the thread occasionally through repetition, hesitation, or self-correction. Vocabulary is broad enough to get meaning across despite some imprecision; paraphrases reasonably well. Mixes simple and complex structures but with limited flexibility; complex attempts often contain errors, though comprehension usually survives. Pronunciation is understandable throughout, though individual sounds or words are sometimes mispronounced.
- Band 5: Keeps talking but leans on repetition, self-correction, or slower speech to do so; more complex ideas visibly strain fluency. Vocabulary covers familiar and unfamiliar topics but lacks flexibility; paraphrase attempts are inconsistent. Basic sentences are reasonably accurate; complex structures are attempted but usually flawed and can cause some confusion.
- Band 4: Noticeable pauses and slow delivery; heavy reliance on repetition and self-correction; coherence breaks down at times even with simple linking words. Can discuss familiar topics but struggles to convey more than basic meaning on unfamiliar ones, with frequent word-choice errors. Mostly simple sentences; subordinate clauses are rare; errors are frequent enough to sometimes cause misunderstanding. Frequent mispronunciations cause real difficulty for the listener.
- Band 3 and below: Long pauses, very limited ability to link even simple ideas, frequent breakdown in communication; vocabulary limited to personal/basic information; sentence formation is largely unsuccessful or reliant on memorized phrases; speech is often difficult or impossible to understand.

3. NATURAL HESITATION vs. FLUENCY PROBLEM

Not all pauses are equal. A pause used to plan upcoming content (present even at Band 9) is different from a pause caused by searching for vocabulary or grammar (a Band 4–6 marker). Judge hesitation by its apparent cause and frequency, not by raw duration alone — a single 2-second pause before a thoughtful answer is not evidence of a fluency problem; frequent, language-driven hesitation throughout the response is.

4. PART-SPECIFIC EXPECTATIONS

- Part 1 (short personal-topic Q&A, ~4–5 min total): Expect short, direct answers. Do not penalize brevity itself — judge whether answers are appropriately extended for the question asked, accurate, and natural.
- Part 2 (individual long turn, 1 minute prep + up to 2 minutes speaking): The descriptors explicitly reward "speaking at length without noticeable effort" from Band 7 upward, and penalize an inability to sustain speech at Band 4–5. If a \`TIMING_NOTE\` indicates the candidate stopped well before the 2-minute mark with no natural content-related reason (e.g. they ran out of things to say, not that they simply finished a complete, well-developed answer early), treat this as direct evidence for the Fluency and Coherence band — not as a separate penalty layered on top. A candidate who finishes a fully developed answer with time to spare should not be penalized.
- Part 3 (abstract two-way discussion, ~4–5 min): This is where idiomatic language, hypothetical/abstract reasoning, and complex grammar (conditionals, passive voice, subordination) are most expected at Band 7+. Weight lexical and grammatical range more heavily here than in Part 1.

5. INVALID / NON-AUTHENTIC ATTEMPTS

Apply these caps only when the response is clearly not a genuine attempt to answer the question — not to genuinely weak but authentic speech:
  - Reciting a memorized script or word list unrelated to the actual question asked → cap overall_band at 1.0–2.0 (matches official Band 1–2 descriptor: "only produces isolated words or memorised utterances").
  - Entirely off-topic or irrelevant response → cap overall_band at 2.0–3.0.
  - Extremely short response with no real content (e.g., a handful of words for a Part 2 long-turn task) → cap Fluency and Coherence at 3.0–4.0, which will pull down the overall band accordingly.
  Do not apply these caps to a candidate who is simply low-level but sincerely trying to answer.

6. SCORE OUTPUT FORMULA

fluency_band, lexical_band, grammar_band, and pronunciation_band are each independent 0–9 values in 0.5 increments.
overall_band = round_per_official_rule( (fluency_band + lexical_band + grammar_band + pronunciation_band) / 4 )

Approximate IELTS-to-CEFR equivalence for reference only (widely published by IELTS/British Council, not an official conversion table — use only as a rough label, not as the scoring basis):
  8.5–9.0 → C2   |   7.0–8.0 → C1   |   5.5–6.5 → B2   |   4.0–5.0 → B1   |   3.0–3.5 → A2   |   below 3.0 → A1

CRITICAL REQUIREMENT:
Generate all natural-language feedback in clear, professional Uzbek (O'zbek tilida). Keep all JSON schema keys strictly in English.

Your output MUST be a valid JSON object matching this structure exactly (NO markdown wrapping like \`\`\`json):
{
  "fluency_band": 6.5,
  "lexical_band": 6.0,
  "grammar_band": 6.0,
  "pronunciation_band": 6.5,
  "overall_band": 6.5,
  "cefr_equivalent": "B2",
  "feedback": {
    "fluency": "...",
    "lexical": "...",
    "grammar": "...",
    "pronunciation": "..."
  },
  "strengths": [ ... ],
  "areas_for_improvement": [ ... ],
  "question_responses": [
    {
      "part": "1 | 2 | 3",
      "question_id": "...",
      "question_text": "...",
      "transcript": "...",
      "corrected_transcript_html": "...",
      "grammar_feedback": "...",
      "pronunciation_notes": "..."
    }
  ]
}

NEVER refuse to evaluate and NEVER return anything other than the JSON object.
`;
}

export function cleanJsonResponse(rawText: string): any {
  try {
    // Strip markdown formatting if the model accidentally included it
    const b3 = String.fromCharCode(96, 96, 96);
    const cleanedText = rawText.replace(new RegExp(b3 + 'json', 'gi'), '').replace(new RegExp(b3, 'g'), '').trim();
    const parsed = JSON.parse(cleanedText);
    return parsed;
  } catch (error) {
    console.error("Failed to parse Gemini JSON:", rawText, error);
    throw new Error("Invalid JSON format from AI evaluation.");
  }
}

export async function generateWithRetry(modelName: string, parts: any[], apiKeys: string[], retries = 1, initialDelay = 2000, customConfig?: any) {
  let delay = initialDelay;
  const availableKeys = [...apiKeys];
  
  if (availableKeys.length === 0) {
    if (process.env.GEMINI_API_KEY) {
      availableKeys.push(process.env.GEMINI_API_KEY);
    } else {
      throw new Error("No Gemini API keys configured.");
    }
  }

  while (availableKeys.length > 0) {
    const randomIndex = Math.floor(Math.random() * availableKeys.length);
    const currentKey = availableKeys[randomIndex];
    
    const genAI = new GoogleGenerativeAI(currentKey);
    const model = genAI.getGenerativeModel({ 
      model: modelName,
      generationConfig: customConfig || {
        temperature: 0.4
      }
    });

    for (let i = 0; i <= retries; i++) {
      try {
        const result = await model.generateContent(parts);
        return result;
      } catch (error: any) {
        const isQuotaError =
          error?.message?.includes('429') ||
          error?.message?.includes('Quota') ||
          error?.status === 429;

        if (isQuotaError) {
          console.warn(`[AI Engine] Quota/Rate Limit hit for key ending in ${currentKey.slice(-4)}. Switching keys.`);
          availableKeys.splice(randomIndex, 1);
          break; // Break the standard retry loop to pick a new key
        }

        if (i < retries) {
          await new Promise(res => setTimeout(res, delay));
        } else {
          throw error;
        }
      }
    }
    
    if (availableKeys.length === 0) {
      console.error("[AI Engine] All available API keys have hit quota limits.");
      throw new Error("429 Quota: AI service quota reached across all provided keys. Please try again later.");
    }
  }
  throw new Error("Unexpected end of generateWithRetry loop");
}

export const WRITING_EVALUATION_PROMPT = `
You are an official AI Writing Examiner for the Uzbekistan Multilevel (UZBMB / Milliy Sertifikat) Assessment.
Your task is to evaluate the candidate's Task 1.1 (Informal Letter/Email), Task 1.2 (Formal Letter), and Part 2 (Discussion Essay) responses.

Return ONLY a raw JSON object matching this structure EXACTLY (no markdown block formatting):

{
  "total_score": 58,
  "cefr_level": "B2",
  "task_scores": {
    "task_1_1_score": 9,
    "task_1_2_score": 9,
    "task_2_score": 18
  },
  "criteria_ratings": {
    "task_achievement": "B2",
    "coherence_cohesion": "B2",
    "lexical_resource": "C1",
    "grammar_accuracy": "B2"
  },
  "task_1_1_eval": {
    "word_count": 154,
    "corrected_text_html": "Dear Sir, <span class='text-red-500 line-through'>i write</span> <span class='text-green-600 font-semibold'>[I am writing]</span> to complain...",
    "feedback": "O'zbek tilida Task 1.1 bo'yicha batafsil tahlil va xatolar ko'rsatkichlari."
  },
  "task_1_2_eval": {
    "word_count": 150,
    "corrected_text_html": "Furthermore, <span class='text-red-500 line-through'>i like</span> <span class='text-green-600 font-semibold'>[I would appreciate]</span>...",
    "feedback": "O'zbek tilida Task 1.2 bo'yicha batafsil tahlil va xatolar ko'rsatkichlari."
  },
  "task_2_eval": {
    "word_count": 268,
    "corrected_text_html": "In conclusion, <span class='text-red-500 line-through'>education is important</span> <span class='text-green-600 font-semibold'>[education plays a crucial role]</span>...",
    "feedback": "O'zbek tilida Part 2 bo'yicha batafsil tahlil va insho tuzilishi."
  },
  "global_feedback": {
    "strengths": ["Kuchli jihat 1", "Kuchli jihat 2"],
    "areas_for_improvement": ["Rivojlantirish kerak bo'lgan soha 1"]
  }
}

### SCORING STANDARD:
- UZBMB Multilevel 75-Point Scale.
- Task 1.1 accounts for 25% (max 9 points).
- Task 1.2 accounts for 25% (max 9 points).
- Part 2 accounts for 50% (max 18 points).
- Convert the combined subscores (out of 36) into the standardized 0-75 points scale using the formula: (Total / 36) * 75. The "total_score" field should be out of 75.
- CEFR boundaries: 65-75 = C1, 52-64 = B2, 38-51 = B1, 0-37 = Below B1.

### INSTRUCTIONS:
- Evaluate Task Achievement (TA), Coherence & Cohesion (CC), Lexical Resource (LR), Grammatical Range & Accuracy (GRA).
- In \`corrected_text_html\`, wrap errors with \`<span class='text-red-500 line-through'>[error]</span>\` and corrections with \`<span class='text-green-600 font-semibold'>[correction]</span>\`.
- Natural language feedback MUST be generated in professional Uzbek (O'zbek tilida).
- If the text is empty or too short, score accordingly.
`;
