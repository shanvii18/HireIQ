"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { UploadCloud, Brain, Target, Loader2 } from "lucide-react";
import { motion } from "framer-motion";
import { analyzeResume, ApiError, RESULT_STORAGE_KEY } from "@/lib/api";

const MAX_FILE_MB = 5;
const MIN_JD_LENGTH = 10;

export default function ManualAnalysisPage() {
  const router = useRouter();

  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [jd, setJd] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validate = (): string | null => {
    if (!resumeFile) return "Please upload your resume as a PDF.";
    if (!resumeFile.name.toLowerCase().endsWith(".pdf")) return "Only PDF resumes are supported.";
    if (resumeFile.size > MAX_FILE_MB * 1024 * 1024) return `The PDF must be under ${MAX_FILE_MB} MB.`;
    if (jd.trim().length < MIN_JD_LENGTH) return "Please paste the full job description.";
    return null;
  };

  const handleAnalyze = async () => {
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const result = await analyzeResume(resumeFile as File, jd.trim());
      localStorage.setItem(RESULT_STORAGE_KEY, JSON.stringify(result));
      router.push("/result");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#020617] text-white flex items-center justify-center px-6 py-12">
      <Card className="w-full max-w-5xl bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl">
        <CardContent className="p-10 space-y-10">
          {/* Heading */}
          <div className="text-center">
            <h1 className="text-4xl font-bold">Resume Analysis</h1>
            <p className="text-slate-400 mt-2">Upload resume + paste JD to get AI insights</p>
          </div>

          {/* Resume + JD */}
          <div className="grid md:grid-cols-2 gap-8">
            {/* Resume Upload */}
            <div className="rounded-2xl bg-white/5 border border-white/10 p-6">
              <div className="flex items-center gap-2 mb-4">
                <UploadCloud className="text-purple-300" />
                <h2 className="font-semibold">Upload Resume (PDF)</h2>
              </div>

              <input
                type="file"
                accept=".pdf,application/pdf"
                disabled={loading}
                onChange={(e) => setResumeFile(e.target.files?.[0] ?? null)}
                className="w-full text-sm"
              />

              {resumeFile && <p className="mt-3 text-xs text-green-400">Selected: {resumeFile.name}</p>}
            </div>

            {/* JD */}
            <div className="rounded-2xl bg-white/5 border border-white/10 p-6">
              <div className="flex items-center gap-2 mb-4">
                <Brain className="text-pink-300" />
                <h2 className="font-semibold">Job Description</h2>
              </div>

              <textarea
                placeholder="Paste Job Description..."
                value={jd}
                disabled={loading}
                onChange={(e) => setJd(e.target.value)}
                className="w-full h-48 rounded-xl bg-white/5 border border-white/10 p-4 text-sm outline-none"
              />
            </div>
          </div>

          {/* AI Info */}
          <div className="rounded-2xl bg-white/5 border border-white/10 p-6 space-y-3">
            <h2 className="font-semibold mb-2">AI Will Analyze</h2>
            {["ATS Score", "Skill Match", "Skill Gaps", "Interview Questions"].map((label) => (
              <div key={label} className="flex items-center gap-2">
                <Target className="text-cyan-400" />
                <span>{label}</span>
              </div>
            ))}
          </div>

          {error && (
            <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
              {error}
            </p>
          )}

          {/* Button */}
          <div className="flex justify-center">
            <motion.button
              onClick={handleAnalyze}
              disabled={loading}
              whileHover={loading ? undefined : { scale: 1.05, y: -3 }}
              whileTap={loading ? undefined : { scale: 0.95 }}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 px-8 py-3 font-semibold shadow-lg shadow-purple-500/30 disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Analyzing your resume...
                </>
              ) : (
                "Analyze Now →"
              )}
            </motion.button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
