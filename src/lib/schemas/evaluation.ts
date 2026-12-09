import { z } from 'zod';

const questionResponseSchema = z.object({
  question_id: z.string(),
  question_text: z.string().optional(),
  transcript: z.string().optional(),
  corrected_transcript_html: z.string().optional(),
  grammar_feedback: z.string().optional(),
  pronunciation_notes: z.string().optional(),
});

export const evaluationSchema = z.object({
  studentName: z.string().min(1).max(200),
  groupName: z.string().min(1).max(200),
  teacherName: z.string().min(1).max(200),
  sessionToken: z.string().min(1), // signed JWT — never the raw passcode
  overallScore: z.coerce.number().min(0).max(75), // UZBMB max is 75, IELTS max is 9.0
  fluencyScore: z.coerce.number().min(0).max(75).nullable().optional(),
  lexicalScore: z.coerce.number().min(0).max(75).nullable().optional(),
  grammarScore: z.coerce.number().min(0).max(75).nullable().optional(),
  pronunciationScore: z.coerce.number().min(0).max(75).nullable().optional(),
  overallBand: z.string().min(1).catch('-'),
  examType: z.enum(['speaking', 'writing']).optional().default('speaking'),
  evaluation: z.record(z.string(), z.any()), // Accommodate both speaking and writing schemas
});

