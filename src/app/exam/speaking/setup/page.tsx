'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Mic, ChevronRight, ArrowLeft, CheckCircle2, Loader2, Shield, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MicTestRecorder } from '@/components/shared/AudioRecorder';
import { EXAM_PARTS, EXAM_QUESTIONS } from '@/lib/questions';
import { supabase } from '@/lib/supabase';
import { ExamQuestion } from '@/lib/types';
import { clearExamState } from '@/lib/examState';

type SetupStep = 'overview' | 'mictest' | 'ready';
type ExamMode = 'full' | 'part1' | 'part2' | 'part3';

export default function ExamSetupPage() {
  const router = useRouter();
  const [step, setStep] = useState<SetupStep>('overview');
  const [micPassed, setMicPassed] = useState(false);
  const [studentName, setStudentName] = useState('');
  const [programme, setProgramme] = useState<'CEFR' | 'IELTS'>('CEFR');
  const [questions, setQuestions] = useState<ExamQuestion[] | null>(null);
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(true);
  const [examMode, setExamMode] = useState<ExamMode>('full');
  const [isFullExam, setIsFullExam] = useState(false);

  useEffect(() => {
    const session = sessionStorage.getItem('examSession');
    if (!session) {
      router.replace('/');
      return;
    }
    const parsed = JSON.parse(session);
    const activeProg: 'CEFR' | 'IELTS' = parsed.programme === 'IELTS' ? 'IELTS' : 'CEFR';
    setProgramme(activeProg);
    setStudentName(parsed.fullName?.split(' ')[0] ?? 'Student');
    
    if (sessionStorage.getItem('fullExamState')) {
      setIsFullExam(true);
    }

    // Fetch random questions
    const fetchQuestions = async () => {
      try {
        const { data, error } = await supabase
          .from('questions')
          .select('*')
          .eq('is_active', true)
          .eq('programme', activeProg);

        if (error) throw error;

        // Fisher-Yates Shuffle utility for unbiased randomization
        const shuffle = (arr: any[]) => {
          const result = [...arr];
          for (let i = result.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [result[i], result[j]] = [result[j], result[i]];
          }
          return result;
        };

        const timingsRes = await fetch('/api/admin/questions/timings');
        const timingsJson = await timingsRes.json();
        const timingsMap = Object.fromEntries((timingsJson.data || []).map((t: any) => [t.part, t]));

        let finalRawQuestions: any[] = [];

        if (activeProg === 'IELTS') {
          if (!data || data.length === 0) {
            finalRawQuestions = [];
          } else {
            const ieltsP1Timing = timingsMap['ielts_part1'] || { prep_seconds: 5, speak_seconds: 25 };
            const ieltsP2Timing = timingsMap['ielts_part2'] || { prep_seconds: 60, speak_seconds: 120 };
            const ieltsP3Timing = timingsMap['ielts_part3'] || { prep_seconds: 5, speak_seconds: 45 };

            // 1. Authentic IELTS Part 1 Introduction & Warm-Up Build-Up (3 progressive questions)
            const introOpeners = [
              'Good day, and welcome to the IELTS Speaking test. To start off, could you tell me a little bit about yourself?',
              'Welcome to your IELTS Speaking test. First of all, please introduce yourself and tell me a little about where you live.',
              'Hello, and welcome to the Speaking test. Let’s start with a brief introduction—could you tell me a little bit about yourself and your background?',
            ];
            const introRoleQuestions = [
              'Let’s talk a little more about what you do. Are you currently a student, or do you work?',
              'Now, tell me about your daily life—do you work, or are you a student at the moment?',
              'Moving on to what you do every day: are you studying right now, or are you working?',
            ];
            const introBuildUpQuestions = [
              'What do you enjoy most about your studies or your job, and why did you choose it?',
              'What subjects are you focusing on—or what does your work involve—and what part of it interests you most?',
              'What does a typical weekday look like for you as a student or at work?',
              'How important is what you are studying or doing right now for your future plans?',
            ];

            const warmupQuestions = [
              {
                id: 'ielts_intro_1',
                part: 'part1',
                topic: 'Introduction',
                text: shuffle(introOpeners)[0],
                prep_seconds: ieltsP1Timing.prep_seconds,
                speak_seconds: ieltsP1Timing.speak_seconds,
              },
              {
                id: 'ielts_intro_2',
                part: 'part1',
                topic: 'Introduction',
                text: shuffle(introRoleQuestions)[0],
                prep_seconds: ieltsP1Timing.prep_seconds,
                speak_seconds: ieltsP1Timing.speak_seconds,
              },
              {
                id: 'ielts_intro_3',
                part: 'part1',
                topic: 'Introduction',
                text: shuffle(introBuildUpQuestions)[0],
                prep_seconds: ieltsP1Timing.prep_seconds,
                speak_seconds: ieltsP1Timing.speak_seconds,
              },
            ];

            // Helper to normalize & match related topics (exact match first, then stemmed keyword overlap)
            const stopWords = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'to', 'for', 'with', 'about', 'your', 'my', 'time', 'thing', 'person', 'place', 'part']);
            const stemWord = (w: string) => w.replace(/(ies)$/, 'y').replace(/(ing|es|s)$/, '');
            const getTopicTokens = (t?: string) =>
              (t || '')
                .toLowerCase()
                .replace(/[^a-z0-9\s]/g, ' ')
                .split(/\s+/)
                .map(stemWord)
                .filter((w) => w.length >= 3 && !stopWords.has(w));

            const topicsMatch = (a?: string, b?: string): 'exact' | 'related' | false => {
              const normA = (a || '').trim().toLowerCase();
              const normB = (b || '').trim().toLowerCase();
              if (!normA || !normB) return false;
              if (normA === normB) return 'exact';
              const tokensA = getTopicTokens(normA);
              const tokensB = new Set(getTopicTokens(normB));
              if (tokensA.length === 0 || tokensB.size === 0) return false;
              return tokensA.some((tok) => tokensB.has(tok)) ? 'related' : false;
            };

            const genericTopicLabels = new Set(['general', 'interview', 'part 1', 'part1', 'part 2', 'part2', 'part 3', 'part3', 'introduction', 'personal', 'personal questions', 'discussion', 'cue card']);
            const hasTransitionPrefix = (txt: string) => /^(now[,\s]|let['’]s\s|moving on|we['’]ve been)/i.test(txt.trim());

            // 2. Filter Part 1, Part 2, and Part 3 pools
            const redundantWarmupRegex = /\b(work or (are you )?a student|are you a student or do you work|what is your full name|tell me (a little )?about yourself)\b/i;
            const part1Pool = data
              .filter(q => q.part === 'part1' || q.part === 'part1_2')
              .filter(q => !redundantWarmupRegex.test(q.text || ''));
            const part2Pool = data.filter(q => q.part === 'part2');
            const part3Pool = data.filter(q => q.part === 'part3');

            // 3. Select Part 2 + Part 3 FIRST so they are GUARANTEED to share the same topic
            // Find which Part 2 Cue Cards have matching Part 3 questions (and bonus if Part 1 also has that topic)
            const findMatchingPart3 = (cueTopic?: string) => {
              if (!cueTopic || genericTopicLabels.has(cueTopic.trim().toLowerCase())) return [];
              const exact = part3Pool.filter(q => topicsMatch(q.topic, cueTopic) === 'exact');
              if (exact.length > 0) return exact;
              // Related fallback: pick ONE cohesive related Part 3 topic (never mix multiple different Part 3 topics)
              const related = part3Pool.filter(q => topicsMatch(q.topic, cueTopic) === 'related');
              if (related.length === 0) return [];
              const bestRelatedTopic = (related[0].topic || '').trim().toLowerCase();
              return related.filter(q => (q.topic || '').trim().toLowerCase() === bestRelatedTopic);
            };

            const pairedP2Candidates = part2Pool.filter(p2 => findMatchingPart3(p2.topic).length > 0);
            const p2CandidatePool = pairedP2Candidates.length > 0 ? pairedP2Candidates : part2Pool;

            const p2Selected = shuffle(p2CandidatePool)[0];
            let p3Questions = p2Selected ? shuffle(findMatchingPart3(p2Selected.topic)).slice(0, 5) : [];

            // CRITICAL: In real IELTS, Part 3 NEVER jumps away from Part 2's topic.
            // Do NOT pad Part 3 with random unrelated topics if p3Questions already has >= 1 matching questions!
            // Only if p3Questions is completely empty (0 matching Part 3 questions in DB), pick ONE single Part 3 topic cohesively.
            if (p3Questions.length === 0 && part3Pool.length > 0) {
              const p3Topics = Array.from(new Set(part3Pool.map(q => (q.topic || '').trim().toLowerCase()).filter(Boolean)));
              const fallbackP3Topic = shuffle(p3Topics)[0];
              p3Questions = shuffle(
                fallbackP3Topic
                  ? part3Pool.filter(q => (q.topic || '').trim().toLowerCase() === fallbackP3Topic)
                  : part3Pool
              ).slice(0, 5);
            }

            // 4. Select 2 Part 1 Topics DISTINCT from Part 2's topic (authentic real IELTS rule:
            // Part 1 covers Intro + 2 everyday topics, then Part 2 deliberately jumps to a brand-new topic that Part 3 continues).
            const warmupTopicNames = new Set(['introduction', 'work', 'study', 'studies', 'work or studies', 'work and studies', 'work/studies']);
            const allP1Topics = Array.from(
              new Set(part1Pool.map(q => (q.topic || '').trim().toLowerCase()).filter(Boolean))
            );

            const isDistinctFromP2 = (t: string) =>
              !p2Selected?.topic || topicsMatch(t, p2Selected.topic) === false;

            const distinctFreshTopics = shuffle(
              allP1Topics.filter(t => isDistinctFromP2(t) && !warmupTopicNames.has(t))
            );
            const overlappingOrWarmupTopics = shuffle(
              allP1Topics.filter(t => !distinctFreshTopics.includes(t))
            );
            const selectedTopics = [...distinctFreshTopics, ...overlappingOrWarmupTopics].slice(0, 2);

            let uploadedP1Questions: any[] = [];
            selectedTopics.forEach((topicKey, topicIdx) => {
              const topicQs = shuffle(
                part1Pool.filter(q => (q.topic || '').trim().toLowerCase() === topicKey)
              ).slice(0, 3);

              topicQs.forEach((q, qIdx) => {
                let text = (q.text || '').trim();
                const cleanTopic = (q.topic || '').trim();
                if (qIdx === 0 && cleanTopic && !genericTopicLabels.has(cleanTopic.toLowerCase()) && !hasTransitionPrefix(text)) {
                  text =
                    topicIdx === 0
                      ? `Now, let’s move on to the topic of ${cleanTopic.toLowerCase()}. ${text}`
                      : `Let’s talk about a different topic now: ${cleanTopic.toLowerCase()}. ${text}`;
                }
                uploadedP1Questions.push({ ...q, text });
              });
            });

            if (uploadedP1Questions.length === 0 && part1Pool.length > 0) {
              uploadedP1Questions = shuffle(part1Pool).slice(0, 6);
            }

            p3Questions = p3Questions.map((q, idx) => {
              let text = (q.text || '').trim();
              if (idx === 0 && !hasTransitionPrefix(text)) {
                const p2CleanTopic = (p2Selected?.topic || q.topic || '').trim();
                text = p2CleanTopic && !genericTopicLabels.has(p2CleanTopic.toLowerCase())
                  ? `We’ve been talking about ${p2CleanTopic.toLowerCase()}, and now let’s move on to Part 3 to discuss some broader questions on this topic. ${text}`
                  : `Now let’s move on to Part 3 and discuss some more general, abstract questions. ${text}`;
              }
              return { ...q, text };
            });

            finalRawQuestions = [
              ...warmupQuestions,
              ...uploadedP1Questions.map(q => ({
                ...q,
                part: 'part1',
                prep_seconds: q.prep_seconds ?? ieltsP1Timing.prep_seconds,
                speak_seconds: q.speak_seconds ?? ieltsP1Timing.speak_seconds,
              })),
              ...(p2Selected ? [{
                ...p2Selected,
                prep_seconds: p2Selected.prep_seconds ?? ieltsP2Timing.prep_seconds,
                speak_seconds: p2Selected.speak_seconds ?? ieltsP2Timing.speak_seconds,
              }] : []),
              ...p3Questions.map(q => ({
                ...q,
                prep_seconds: q.prep_seconds ?? ieltsP3Timing.prep_seconds,
                speak_seconds: q.speak_seconds ?? ieltsP3Timing.speak_seconds,
              })),
            ];
          }
        } else {
          // CEFR
          // Part 1: 3 standard
          const p1Standard = shuffle((data || []).filter(q => q.part === 'part1' && q.question_type === 'standard')).slice(0, 3);
          
          // Part 1.2: 3 image questions (derived from 1 single image pair)
          const p1ImageSource = shuffle((data || []).filter(q => q.part === 'part1_2'))[0];
          const p1ImageQuestions = p1ImageSource ? (() => {
            const tFirst = timingsMap['part1_2_first'] || { prep_seconds: p1ImageSource.prep_seconds, speak_seconds: p1ImageSource.speak_seconds };
            const tRest = timingsMap['part1_2_rest'] || { prep_seconds: 5, speak_seconds: 30 };

            const subQs = (p1ImageSource.table_data as any)?.sub_questions;
            if (subQs && Array.isArray(subQs) && subQs.length === 3) {
              return [
                { ...p1ImageSource, id: p1ImageSource.id + '_q1', text: subQs[0], prep_seconds: tFirst.prep_seconds, speak_seconds: tFirst.speak_seconds },
                { ...p1ImageSource, id: p1ImageSource.id + '_q2', text: subQs[1], prep_seconds: tRest.prep_seconds, speak_seconds: tRest.speak_seconds },
                { ...p1ImageSource, id: p1ImageSource.id + '_q3', text: subQs[2], prep_seconds: tRest.prep_seconds, speak_seconds: tRest.speak_seconds }
              ];
            }

            let bullets: string[] = [];
            const text = p1ImageSource.text;
            if (text.includes('*') || text.includes('- ')) {
              bullets = text.split(/(?:\n+)|(?=\*)|(?=- )/)
                .map((s: string) => s.replace(/^[\*\-]\s*/, '').trim())
                .filter(Boolean);
            } else if (text.includes('\n')) {
              bullets = text.split(/\n+/).map((s: string) => s.trim()).filter(Boolean);
            } else {
              // Split by sentences if no explicit list markers
              bullets = text.split(/(?<=[.?!])\s+/).map((s: string) => s.trim()).filter(Boolean);
            }
            if (bullets.length === 0) bullets = [text];

            return bullets.map((qText, idx) => ({
              ...p1ImageSource,
              id: p1ImageSource.id + '_q' + (idx + 1),
              text: qText,
              prep_seconds: idx === 0 ? tFirst.prep_seconds : tRest.prep_seconds,
              speak_seconds: idx === 0 ? tFirst.speak_seconds : tRest.speak_seconds
            }));
          })() : [];
          
          // Part 2: 1 question
          const p2Image = shuffle((data || []).filter(q => q.part === 'part2')).slice(0, 1);
          
          // Part 3: 1 debate question
          const p3Debate = shuffle((data || []).filter(q => q.part === 'part3')).slice(0, 1);

          finalRawQuestions = [...p1Standard, ...p1ImageQuestions, ...p2Image, ...p3Debate];
        }

        const selectedQuestions = finalRawQuestions.map((q, idx) => ({
          id: q.id,
          part: q.part,
          partLabel: q.part === 'part1' ? 'Part 1' : q.part === 'part1_2' ? 'Part 1.2' : q.part === 'part2' ? 'Part 2' : 'Part 3',
          questionNumber: idx + 1,
          text: q.text,
          prepSeconds: q.prep_seconds,
          speakSeconds: q.speak_seconds,
          topic: q.topic,
          imageUrl: activeProg === 'IELTS' ? undefined : q.image_url,
          tableData: activeProg === 'IELTS' ? undefined : q.table_data
        }));

        setQuestions(selectedQuestions.length === 0 && activeProg === 'CEFR' ? EXAM_QUESTIONS : selectedQuestions);
      } catch (err) {
        console.error('Failed to load questions:', err);
        setQuestions(activeProg === 'CEFR' ? EXAM_QUESTIONS : []);
      } finally {
        setIsLoadingQuestions(false);
      }
    };

    fetchQuestions();
  }, [router]);

  const handleMicComplete = (passed: boolean) => {
    setMicPassed(passed);
    if (passed) setStep('ready');
  };

  const getFilteredModeQuestions = () => {
    if (!questions) return [];
    if (examMode === 'full') return questions;
    if (examMode === 'part1') return questions.filter(q => q.part === 'part1' || q.part === 'part1_2');
    return questions.filter(q => q.part === examMode);
  };

  const startExam = async () => {
    const filteredQuestions = getFilteredModeQuestions();
    if (filteredQuestions.length === 0) {
      alert(`No ${programme} questions are available for the selected mode.`);
      return;
    }
    sessionStorage.setItem('randomQuestions', JSON.stringify(filteredQuestions));
    sessionStorage.setItem('examMode', examMode);
    
    const sessionStr = sessionStorage.getItem('examSession');
    if (sessionStr) {
      const { sessionToken } = JSON.parse(sessionStr);
      await clearExamState(sessionToken, 'speaking');
    }

    router.push('/exam/speaking/session');
  };

  const dashboardPath = programme === 'IELTS' ? '/dashboard/ielts' : '/dashboard';
  const activeModeQuestions = getFilteredModeQuestions();
  const estimatedMinutes = Math.max(
    2,
    Math.round(activeModeQuestions.reduce((sum, q) => sum + (q.prepSeconds || 0) + (q.speakSeconds || 0), 0) / 60)
  );

  if (isLoadingQuestions) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 dark:bg-slate-950 flex flex-col items-center justify-center p-6 fade-in">
        <div className="flex flex-col items-center justify-center space-y-8 max-w-sm w-full">
          <div className="relative flex items-center justify-center w-28 h-28">
            <div className="absolute inset-0 border-4 border-slate-100 dark:border-slate-800 dark:border-slate-800 rounded-full shadow-inner"></div>
            <div className="absolute inset-0 border-4 border-teal-500 rounded-full border-t-transparent animate-spin shadow-[0_0_15px_rgba(20,184,166,0.3)]"></div>
            <div className="absolute inset-2 border-4 border-violet-500 rounded-full border-b-transparent animate-[spin_2s_linear_reverse] opacity-70"></div>
            <div className="absolute inset-0 flex items-center justify-center bg-white/50 backdrop-blur-sm rounded-full m-3">
              <Shield className="w-10 h-10 text-teal-600 animate-pulse drop-shadow-md" />
            </div>
          </div>
          
          <div className="text-center space-y-3 w-full bg-white dark:bg-slate-900 dark:bg-slate-900 p-6 rounded-2xl shadow-xl shadow-slate-200/50 border border-slate-100 dark:border-slate-800 dark:border-slate-800 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-teal-400 via-violet-500 to-amber-400 animate-gradient-x" />
            <h2 className="text-2xl font-black text-slate-800 dark:text-slate-200 dark:text-slate-200 tracking-tight">Preparing Exam</h2>
            <p className="text-slate-500 dark:text-slate-400 dark:text-slate-400 text-sm font-medium">Loading and securing randomized questions...</p>
            <div className="w-full bg-slate-100 dark:bg-slate-800 dark:bg-slate-800 h-2 rounded-full mt-4 overflow-hidden">
              <div className="bg-teal-500 h-full rounded-full w-2/3 animate-pulse"></div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (programme === 'IELTS' && (!questions || questions.length === 0)) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-3xl p-8 shadow-xl border border-slate-100 dark:border-slate-800 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950 text-amber-600 flex items-center justify-center mx-auto">
            <Mic className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">No IELTS Speaking Questions Yet</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            Your administrator hasn&apos;t uploaded IELTS Speaking questions to the question bank yet. Once a speaking PDF or question set is uploaded in Admin, you can start right away.
          </p>
          <Button onClick={() => router.push(dashboardPath)} className="w-full bg-slate-900 hover:bg-slate-800 text-white rounded-xl h-11 font-bold">
            Return to IELTS Dashboard
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 dark:bg-slate-950  flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 dark:bg-slate-900  rounded-[var(--radius-lg)] shadow-xl overflow-hidden border border-slate-100 dark:border-slate-800 dark:border-slate-800 ">
        
        {/* Header Area */}
        <div className="bg-slate-900  text-white p-8 pb-10 text-center relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-teal-400 via-emerald-400 to-teal-500" />
          <div className="absolute opacity-10 -right-12 -top-12">
            <Mic size={180} />
          </div>
          
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-white/10 backdrop-blur-md mb-6 ring-1 ring-white/20 relative z-10">
            <Mic className="w-8 h-8 text-teal-300" />
          </div>
          <h1 className="text-3xl font-bold mb-2 tracking-tight relative z-10">
            {programme === 'IELTS' ? 'IELTS Speaking Exam' : 'Speaking Exam'}
          </h1>
          <p className="text-slate-300 text-lg max-w-lg mx-auto leading-relaxed relative z-10">
            Welcome, <span className="text-white font-semibold">{studentName}</span>. 
            {step === 'overview' ? ' Please familiarize yourself with the instructions.' : step === 'mictest' ? ' Let\'s test your microphone.' : ' You are ready to begin.'}
          </p>
          
          {/* Step indicators */}
          <div className="flex gap-2 justify-center mt-6 relative z-10">
            {(['overview', 'mictest', 'ready'] as SetupStep[]).map((s) => (
              <div
                key={s}
                className={`w-2 h-2 rounded-full transition-all ${
                  step === s ? 'bg-white dark:bg-slate-900 dark:bg-slate-900 scale-125' : 'bg-white/40'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="p-8">
          {/* ---- Step 1: Overview ---- */}
          {step === 'overview' && (
            <div className="fade-in">

          <div className="space-y-8">
            <div className="flex items-start gap-4">
              <div className="bg-teal-50 text-teal-600 p-3 rounded-xl mt-1">
                <span className="font-black text-lg">P1</span>
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-1">
                    {programme === 'IELTS' ? 'Part 1: Introduction & Interview' : 'Part 1: Short Answer and Picture Comparison'}
                  </h3>
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed mb-3">
                  {programme === 'IELTS'
                    ? 'Everyday personal questions across familiar topics (such as hometown, work/studies, or daily life). Answer naturally and directly.'
                    : 'Questions 1-6. You will have 5-10 seconds to prepare and 30-45 seconds to answer each question.'}
                </p>
                <div className="flex gap-3 text-xs">
                  <div className="bg-amber-50 dark:bg-amber-950 border border-amber-200 px-2.5 py-1 rounded-lg text-amber-700 font-medium">
                    {programme === 'IELTS' ? '~5s prep' : '5-10s prep'}
                  </div>
                  <div className="bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-lg text-teal-700 font-medium">
                    {programme === 'IELTS' ? '~25s answer' : '30-45s answer'}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="bg-violet-50 text-violet-600 p-3 rounded-xl mt-1">
                <span className="font-black text-lg">P2</span>
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-1">
                    {programme === 'IELTS' ? 'Part 2: Individual Long Turn (Cue Card)' : 'Part 2: Topic Presentation'}
                  </h3>
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed mb-3">
                  {programme === 'IELTS'
                    ? 'You will receive a Cue Card topic with guiding bullet points. You have 60 seconds to prepare notes and up to 120 seconds to speak at length.'
                    : 'Question 7. You will have 60 seconds to prepare and 120 seconds to talk about a specific scenario.'}
                </p>
                <div className="flex gap-3 text-xs">
                  <div className="bg-amber-50 dark:bg-amber-950 border border-amber-200 px-2.5 py-1 rounded-lg text-amber-700 font-medium">60s prep</div>
                  <div className="bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-lg text-teal-700 font-medium">120s answer</div>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="bg-amber-50 dark:bg-amber-950 text-amber-600 p-3 rounded-xl mt-1">
                <span className="font-black text-lg">P3</span>
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-1">
                    {programme === 'IELTS' ? 'Part 3: Two-Way Abstract Discussion' : 'Part 3: Abstract Discussion'}
                  </h3>
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed mb-3">
                  {programme === 'IELTS'
                    ? 'Broader, more abstract follow-up questions connected to your Part 2 topic. Develop and explain your ideas with examples.'
                    : 'Question 8. You will have 60 seconds to prepare and 120 seconds to discuss abstract concepts.'}
                </p>
                <div className="flex gap-3 text-xs">
                  <div className="bg-amber-50 dark:bg-amber-950 border border-amber-200 px-2.5 py-1 rounded-lg text-amber-700 font-medium">
                    {programme === 'IELTS' ? '~5s prep' : '60s prep'}
                  </div>
                  <div className="bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-lg text-teal-700 font-medium">
                    {programme === 'IELTS' ? '~45s answer' : '120s answer'}
                  </div>
                </div>
              </div>
            </div>
            
            {!isFullExam && (
              <div className="flex items-start gap-4 mt-8 pt-8 border-t border-slate-100 dark:border-slate-800 dark:border-slate-800">
                <div className="flex-1">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-3">Select Exam Mode</h3>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <button 
                      type="button"
                      onClick={() => setExamMode('full')}
                      className={`p-3 rounded-xl border text-sm font-semibold transition-all ${examMode === 'full' ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white dark:bg-slate-900 dark:bg-slate-900 border-slate-200 dark:border-slate-700 dark:border-slate-700 text-slate-600 dark:text-slate-300 dark:text-slate-300 hover:border-slate-300'}`}
                    >
                      Full Exam
                    </button>
                    <button 
                      type="button"
                      onClick={() => setExamMode('part1')}
                      className={`p-3 rounded-xl border text-sm font-semibold transition-all ${examMode === 'part1' ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white dark:bg-slate-900 dark:bg-slate-900 border-slate-200 dark:border-slate-700 dark:border-slate-700 text-slate-600 dark:text-slate-300 dark:text-slate-300 hover:border-slate-300'}`}
                    >
                      Part 1 Only
                    </button>
                    <button 
                      type="button"
                      onClick={() => setExamMode('part2')}
                      className={`p-3 rounded-xl border text-sm font-semibold transition-all ${examMode === 'part2' ? 'bg-violet-600 border-violet-600 text-white' : 'bg-white dark:bg-slate-900 dark:bg-slate-900 border-slate-200 dark:border-slate-700 dark:border-slate-700 text-slate-600 dark:text-slate-300 dark:text-slate-300 hover:border-slate-300'}`}
                    >
                      Part 2 Only
                    </button>
                    <button 
                      type="button"
                      onClick={() => setExamMode('part3')}
                      className={`p-3 rounded-xl border text-sm font-semibold transition-all ${examMode === 'part3' ? 'bg-amber-600 border-amber-600 text-white' : 'bg-white dark:bg-slate-900 dark:bg-slate-900 border-slate-200 dark:border-slate-700 dark:border-slate-700 text-slate-600 dark:text-slate-300 dark:text-slate-300 hover:border-slate-300'}`}
                    >
                      Part 3 Only
                    </button>
                  </div>
                </div>
              </div>
            )}
            
            <div className="flex items-start gap-4 mt-8 pt-8 border-t border-slate-100 dark:border-slate-800 dark:border-slate-800">
              <div className="bg-blue-50 text-blue-600 p-3 rounded-xl mt-1">
                <Shield className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-1">Exam Conditions</h3>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  Find a quiet room with minimal background noise. Speak clearly and at a natural pace. Use the preparation time to organize your thoughts. The exam will automatically proceed to the next stage when your time is up.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-10 pt-8 border-t border-slate-100 dark:border-slate-800 dark:border-slate-800 flex items-center justify-between">
            <Button 
              variant="ghost" 
              className="text-slate-500 dark:text-slate-400 dark:text-slate-400 hover:text-slate-900"
              onClick={() => router.push(dashboardPath)}
            >
              Cancel and Return
            </Button>
            
            <Button 
              size="lg"
              className="bg-blue-600 hover:bg-blue-700 text-white px-8 rounded-full shadow-lg shadow-blue-600/20 gap-2 font-semibold group transition-all"
              onClick={() => setStep('mictest')}
              id="test-microphone-btn"
            >
              <Mic className="w-5 h-5" />
              Test Microphone
              <ChevronRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
            </Button>
          </div>
              </div>
            )}

            {/* ---- Step 2: Mic Test ---- */}
            {step === 'mictest' && (
              <div className="fade-in">
                <button
                  type="button"
                  onClick={() => setStep('overview')}
                  className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-slate-700 mb-6 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" /> Go Back
                </button>

                <h2 className="text-xl font-black text-slate-800 dark:text-slate-200 dark:text-slate-200  mb-1.5">Test Microphone</h2>
                <p className="text-muted-foreground  text-sm mb-6">
                  Record a short audio sample to unlock the exam.
                </p>

                {/* Sample phrase */}
                <div className="bg-teal-50 border border-teal-200 rounded-2xl p-4 mb-8 text-center">
                  <p className="text-teal-800 font-medium italic text-base">
                    &ldquo;Hello, this is a microphone test — one, two, three.&rdquo;
                  </p>
                </div>

                <div className="flex justify-center">
                  <MicTestRecorder onTestComplete={handleMicComplete} />
                </div>
              </div>
            )}

            {/* ---- Step 3: Ready ---- */}
            {step === 'ready' && (
              <div className="fade-in text-center">
                <div className="w-20 h-20 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-5">
                  <CheckCircle2 className="w-10 h-10 text-emerald-500" />
                </div>
                <h2 className="text-2xl font-black text-slate-800 dark:text-slate-200 dark:text-slate-200  mb-2">All set!</h2>
                <p className="text-muted-foreground  mb-8">
                  Your microphone is working. The exam will start when you press the button below.
                </p>

                <div className="bg-slate-50 dark:bg-slate-950 dark:bg-slate-950  rounded-2xl p-5 mb-8 text-left space-y-2">
                  <p className="text-sm text-muted-foreground  font-medium mb-3">Exam Summary:</p>
                  {[
                    { label: 'Total Questions', value: `${activeModeQuestions.length} ${activeModeQuestions.length === 1 ? 'question' : 'questions'}` },
                    { label: 'Parts', value: examMode === 'full' ? '3 parts' : '1 part' },
                    { label: 'Estimated Duration', value: `~${estimatedMinutes} minutes` },
                    { label: 'Auto-advance', value: 'Yes (timer-controlled)' },
                  ].map((item) => (
                    <div key={item.label} className="flex justify-between text-sm">
                      <span className="text-muted-foreground ">{item.label}</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-300 dark:text-slate-300 ">{item.value}</span>
                    </div>
                  ))}
                </div>

                <Button
                  onClick={startExam}
                  className="w-full h-12 bg-teal-500 hover:bg-teal-600 text-white rounded-xl font-bold text-base gap-2 shadow-lg shadow-teal-500/25"
                  id="start-exam-btn"
                >
                  Start Exam
                  <ChevronRight className="w-5 h-5" />
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Footer note */}
        <p className="text-center text-xs text-muted-foreground mt-4">
          Alpha LC Speaking Examiner · Powered by <a href="https://instagram.com/baxramovv.21" target="_blank" rel="noopener noreferrer" className="hover:underline text-blue-600 font-medium">@baxramovv.21</a>
        </p>
    </div>
  );
}
