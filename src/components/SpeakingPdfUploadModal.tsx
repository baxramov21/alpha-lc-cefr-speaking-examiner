'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { FileText, Loader2, Trash2, UploadCloud, X, CheckCircle2, AlertCircle, Link2, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export interface ExtractedSpeakingQuestion {
  part: string;
  question_type: string;
  topic: string;
  text: string;
  prep_seconds: number;
  speak_seconds: number;
  table_data?: {
    forPoints: string[];
    againstPoints: string[];
  } | null;
  programme: 'CEFR' | 'IELTS';
}

interface SpeakingPdfUploadModalProps {
  open: boolean;
  programme: 'CEFR' | 'IELTS';
  onClose: () => void;
  onSuccess: (stats: { count: number; skipped: number; stats: Record<string, number> }) => void;
}

function parsePageRange(rangeStr: string, totalPages: number): number[] | { error: string } {
  const trimmed = rangeStr.trim();
  if (!trimmed) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }

  const indices = new Set<number>();
  const segments = trimmed.split(',').map((s) => s.trim()).filter(Boolean);

  for (const seg of segments) {
    if (seg.includes('-')) {
      const parts = seg.split('-').map((n) => parseInt(n.trim(), 10));
      if (parts.length !== 2 || isNaN(parts[0]) || isNaN(parts[1]) || parts[0] < 1 || parts[1] < parts[0]) {
        return { error: `Invalid range "${seg}". Use a format like "12-14" or "5, 8-10".` };
      }
      if (parts[1] > totalPages) {
        return { error: `Page ${parts[1]} exceeds the PDF's total length (${totalPages} pages).` };
      }
      for (let p = parts[0]; p <= parts[1]; p++) {
        indices.add(p - 1);
      }
    } else {
      const pageNum = parseInt(seg, 10);
      if (isNaN(pageNum) || pageNum < 1) {
        return { error: `Invalid page number "${seg}".` };
      }
      if (pageNum > totalPages) {
        return { error: `Page ${pageNum} exceeds the PDF's total length (${totalPages} pages).` };
      }
      indices.add(pageNum - 1);
    }
  }

  const sorted = Array.from(indices).sort((a, b) => a - b);
  if (sorted.length > 20) {
    return { error: `You selected ${sorted.length} pages. Please extract at most 20 pages per batch for best AI accuracy.` };
  }
  return sorted;
}

export default function SpeakingPdfUploadModal({
  open,
  programme,
  onClose,
  onSuccess,
}: SpeakingPdfUploadModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rangeInputRef = useRef<HTMLInputElement | null>(null);

  const titleId = useId();
  const fileInputId = useId();
  const rangeInputId = useId();
  const rangeHelpId = useId();
  const errorId = useId();

  const [step, setStep] = useState<'select' | 'review'>('select');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [pageRange, setPageRange] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [extracted, setExtracted] = useState<ExtractedSpeakingQuestion[]>([]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const resetState = () => {
    setStep('select');
    setPdfFile(null);
    setPageCount(null);
    setPageRange('');
    setErrorMsg(null);
    setIsParsing(false);
    setIsSaving(false);
    setExtracted([]);
  };

  const handleDialogClose = () => {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    resetState();
    onClose();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const selected = e.target.files?.[0] || null;
    setPdfFile(selected);
    setPageCount(null);

    if (!selected) return;

    try {
      const bytes = await selected.arrayBuffer();
      const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      setPageCount(pdfDoc.getPageCount());
    } catch (err) {
      console.error('Could not inspect PDF pages:', err);
      setErrorMsg('Unable to read this PDF file. Please make sure it is a valid, uncorrupted PDF.');
    }
  };

  const handleRangeBlur = () => {
    if (!pageRange.trim() || !pageCount) return;
    const check = parsePageRange(pageRange, pageCount);
    if ('error' in check) {
      setErrorMsg(check.error);
    }
  };

  const handleParseSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!pdfFile) {
      setErrorMsg('Please select a PDF file to upload.');
      fileInputRef.current?.focus();
      return;
    }

    setIsParsing(true);
    try {
      const rawBytes = await pdfFile.arrayBuffer();
      const sourcePdf = await PDFDocument.load(rawBytes, { ignoreEncryption: true });
      const total = sourcePdf.getPageCount();

      if (!pageRange.trim() && total > 20) {
        setIsParsing(false);
        setErrorMsg(`This PDF has ${total} pages. Enter a page range (up to 20 pages at a time, e.g., "10-15") so AI extraction stays fast and accurate.`);
        rangeInputRef.current?.focus();
        return;
      }

      const parsedIndices = parsePageRange(pageRange, total);
      if ('error' in parsedIndices) {
        setIsParsing(false);
        setErrorMsg(parsedIndices.error);
        rangeInputRef.current?.focus();
        return;
      }

      let blobToUpload: Blob = pdfFile;
      if (parsedIndices.length < total) {
        const slicedPdf = await PDFDocument.create();
        const copiedPages = await slicedPdf.copyPages(sourcePdf, parsedIndices);
        copiedPages.forEach((p) => slicedPdf.addPage(p));
        const slicedBytes = await slicedPdf.save();
        blobToUpload = new Blob([slicedBytes as unknown as BlobPart], { type: 'application/pdf' });
      }

      const formData = new FormData();
      formData.append('file', blobToUpload, pdfFile.name);
      formData.append('programme', programme);

      const res = await fetch('/api/admin/questions/parse-speaking-pdf', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to parse PDF.');
      }

      setExtracted(data.questions || []);
      setStep('review');
    } catch (err: any) {
      console.error('PDF Parse Error:', err);
      setErrorMsg(err.message || 'An unexpected error occurred while parsing the PDF.');
    } finally {
      setIsParsing(false);
    }
  };

  const updateQuestionField = (idx: number, field: keyof ExtractedSpeakingQuestion, value: any) => {
    setExtracted((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const updated = { ...item, [field]: value };
        if (field === 'part') {
          if (programme === 'IELTS') {
            updated.question_type = 'standard';
            updated.prep_seconds = value === 'part2' ? 60 : 5;
            updated.speak_seconds = value === 'part1' ? 25 : value === 'part2' ? 120 : 45;
          } else {
            updated.question_type = value === 'part1_2' ? 'image' : value === 'part3' ? 'debate' : 'standard';
          }
        }
        return updated;
      })
    );
  };

  const removeQuestion = (idx: number) => {
    setExtracted((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveExtracted = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (extracted.length === 0) {
      setErrorMsg('No questions remaining to save.');
      return;
    }

    setErrorMsg(null);
    setIsSaving(true);
    try {
      const payload = extracted.map((q) => ({
        ...q,
        programme,
        topic: q.topic.trim() || 'General',
        text: q.text.trim(),
      }));

      const res = await fetch('/api/admin/questions/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save questions.');
      }

      onSuccess(data);
      dialogRef.current?.close();
    } catch (err: any) {
      console.error('Save Extracted Questions Error:', err);
      setErrorMsg(err.message || 'Failed to save extracted questions.');
    } finally {
      setIsSaving(false);
    }
  };

  const part2Topics = new Set(
    extracted
      .filter((q) => q.part === 'part2' && q.topic.trim())
      .map((q) => q.topic.trim().toLowerCase())
  );

  const p1Count = extracted.filter((q) => q.part === 'part1' || q.part === 'part1_2').length;
  const p2Count = extracted.filter((q) => q.part === 'part2').length;
  const p3Count = extracted.filter((q) => q.part === 'part3').length;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleDialogClose}
      className="m-auto w-full max-w-4xl rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-0 shadow-2xl open:flex open:flex-col max-h-[90vh]"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950 text-teal-600 flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h1 id={titleId} className="text-lg font-bold text-slate-800 dark:text-slate-100">
              {step === 'select'
                ? `Upload ${programme} Speaking PDF`
                : `Review Extracted ${programme} Questions (${extracted.length})`}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {step === 'select'
                ? 'AI extracts Part 1, Part 2 Cue Cards, and linked Part 3 follow-ups into native app questions.'
                : 'Verify or edit topics, timers, and question text before saving to the question bank.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close upload dialog"
          className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <div
          id={errorId}
          role="status"
          aria-live="polite"
          className="mx-6 mt-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-sm flex items-start gap-2.5 shrink-0"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {step === 'select' ? (
        <form onSubmit={handleParseSubmit} method="post" className="p-6 space-y-6 overflow-y-auto">
          <div className="space-y-2">
            <Label htmlFor={fileInputId} className="font-semibold text-slate-700 dark:text-slate-200">
              1. Speaking PDF File <span aria-hidden="true" className="text-red-500">*</span>
            </Label>
            <input
              ref={fileInputRef}
              id={fileInputId}
              name="pdf_file"
              type="file"
              accept="application/pdf,.pdf"
              required
              aria-invalid={errorMsg && !pdfFile ? 'true' : undefined}
              onChange={handleFileChange}
              className="block w-full text-sm text-slate-600 dark:text-slate-300 rounded-xl border border-slate-300 dark:border-slate-700 p-3 bg-slate-50 dark:bg-slate-950 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-teal-600 file:text-white hover:file:bg-teal-700 cursor-pointer"
            />
            {pageCount !== null && (
              <p className="text-xs font-medium text-teal-600 dark:text-teal-400 flex items-center gap-1.5 mt-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Detected {pageCount} {pageCount === 1 ? 'page' : 'pages'} in {pdfFile?.name}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor={rangeInputId} className="font-semibold text-slate-700 dark:text-slate-200">
              2. Page Range (Optional — recommended for books over 20 pages)
            </Label>
            <Input
              ref={rangeInputRef}
              id={rangeInputId}
              name="page_range"
              type="text"
              value={pageRange}
              onChange={(e) => {
                setPageRange(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              onBlur={handleRangeBlur}
              aria-describedby={rangeHelpId}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Example: 12-14 or 5, 8-10 (leave blank for entire PDF up to 20 pages)"
              className="h-11 rounded-xl"
            />
            <p id={rangeHelpId} className="text-xs text-slate-500 dark:text-slate-400">
              Pages are sliced directly in your browser before uploading so large Cambridge or Makkar books extract quickly without hitting upload limits.
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              onClick={() => dialogRef.current?.close()}
              disabled={isParsing}
              className="rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isParsing}
              className="bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl px-6"
            >
              {isParsing ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Extracting with AI...
                </>
              ) : (
                <>
                  <UploadCloud className="w-4 h-4 mr-2" />
                  Extract Questions from PDF
                </>
              )}
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleSaveExtracted} method="post" className="flex flex-col flex-1 min-h-0">
          {/* Stats Bar */}
          <div className="px-6 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className="px-2.5 py-1 rounded-lg bg-teal-100 text-teal-800">Part 1: {p1Count}</span>
              <span className="px-2.5 py-1 rounded-lg bg-violet-100 text-violet-800">Part 2 Cue Cards: {p2Count}</span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800">Part 3 Follow-ups: {p3Count}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setStep('select');
              }}
              className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-teal-600 flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Choose Different Pages / PDF
            </button>
          </div>

          {/* Scrollable Question Cards */}
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {extracted.map((q, idx) => {
              const isLinkedP3 =
                programme === 'IELTS' &&
                q.part === 'part3' &&
                q.topic.trim() !== '' &&
                part2Topics.has(q.topic.trim().toLowerCase());

              return (
                <div
                  key={idx}
                  className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                      <span className="text-xs font-black text-slate-400">#{idx + 1}</span>
                      <label htmlFor={`pdf-part-${idx}`} className="sr-only">
                        Part for question {idx + 1}
                      </label>
                      <select
                        id={`pdf-part-${idx}`}
                        name={`part_${idx}`}
                        value={q.part}
                        onChange={(e) => updateQuestionField(idx, 'part', e.target.value)}
                        className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs font-bold"
                      >
                        <option value="part1">Part 1</option>
                        {programme === 'CEFR' && <option value="part1_2">Part 1.2 (Image)</option>}
                        <option value="part2">Part 2 (Cue Card)</option>
                        <option value="part3">Part 3</option>
                      </select>

                      <div className="flex items-center gap-1.5 flex-1 min-w-[180px] max-w-xs">
                        <label htmlFor={`pdf-topic-${idx}`} className="text-xs font-semibold text-slate-500">
                          Topic:
                        </label>
                        <Input
                          id={`pdf-topic-${idx}`}
                          name={`topic_${idx}`}
                          type="text"
                          value={q.topic}
                          onChange={(e) => updateQuestionField(idx, 'topic', e.target.value)}
                          className="h-8 text-xs rounded-lg"
                          required
                        />
                      </div>

                      {isLinkedP3 && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <Link2 className="w-3 h-3" /> Linked to Part 2
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1">
                        <label htmlFor={`pdf-prep-${idx}`} className="text-[11px] text-slate-500">
                          Prep(s):
                        </label>
                        <Input
                          id={`pdf-prep-${idx}`}
                          name={`prep_${idx}`}
                          type="number"
                          min={0}
                          max={300}
                          value={q.prep_seconds}
                          onChange={(e) => updateQuestionField(idx, 'prep_seconds', Number(e.target.value))}
                          className="w-16 h-8 text-xs rounded-lg px-2"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <label htmlFor={`pdf-speak-${idx}`} className="text-[11px] text-slate-500">
                          Speak(s):
                        </label>
                        <Input
                          id={`pdf-speak-${idx}`}
                          name={`speak_${idx}`}
                          type="number"
                          min={5}
                          max={600}
                          value={q.speak_seconds}
                          onChange={(e) => updateQuestionField(idx, 'speak_seconds', Number(e.target.value))}
                          className="w-16 h-8 text-xs rounded-lg px-2"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => removeQuestion(idx)}
                        aria-label={`Remove question ${idx + 1}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor={`pdf-text-${idx}`} className="sr-only">
                      Prompt text for question {idx + 1}
                    </label>
                    <textarea
                      id={`pdf-text-${idx}`}
                      name={`text_${idx}`}
                      rows={q.part === 'part2' ? 5 : 2}
                      required
                      value={q.text}
                      onChange={(e) => updateQuestionField(idx, 'text', e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 p-3 text-sm leading-relaxed"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
            <span className="text-xs text-slate-500">
              Duplicates already in {programme} will be skipped automatically.
            </span>
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => dialogRef.current?.close()}
                disabled={isSaving}
                className="rounded-xl"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSaving || extracted.length === 0}
                className="bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl px-6"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  `Save ${extracted.length} Questions to ${programme}`
                )}
              </Button>
            </div>
          </div>
        </form>
      )}
    </dialog>
  );
}
