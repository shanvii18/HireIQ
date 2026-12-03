"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { UploadCloud, Brain, Target } from "lucide-react";
import { motion } from "framer-motion";

export default function ManualAnalysisPage() {
  const router = useRouter();

  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [jd, setJd] = useState("");

  const handleAnalyze = async () => {
    if (!resumeFile || !jd.trim()) {
      alert("Upload resume and fill JD");
      return;
    }

    try {
      router.push("/loading");

      const formData = new FormData();
      formData.append("file", resumeFile);
      formData.append("jd_text", jd);

      const res = await fetch("http://localhost:8000/upload-analyze", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      localStorage.setItem("hireiq_result", JSON.stringify(data));

      setTimeout(() => {
        router.push("/result");
      }, 1500);

    } catch (err) {
      console.error(err);
      alert("Backend issue");
    }
  };

  return (
    <main className="min-h-screen bg-[#020617] text-white flex items-center justify-center px-6 py-12">
      <Card className="w-full max-w-5xl bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl">
        <CardContent className="p-10 space-y-10">

          {/* Heading */}
          <div className="text-center">
            <h1 className="text-4xl font-bold">Resume Analysis</h1>
            <p className="text-slate-400 mt-2">
              Upload resume + paste JD to get AI insights
            </p>
          </div>

          {/* Resume + JD */}
          <div className="grid md:grid-cols-2 gap-8">

            {/* Resume Upload */}
            <div className="rounded-2xl bg-white/5 border border-white/10 p-6">
              <div className="flex items-center gap-2 mb-4">
                <UploadCloud className="text-purple-300" />
                <h2 className="font-semibold">Upload Resume</h2>
              </div>

              <input
                type="file"
                accept=".pdf,.doc,.docx"
                onChange={(e) =>
                  setResumeFile(e.target.files?.[0] || null)
                }
                className="w-full text-sm"
              />

              {resumeFile && (
                <p className="mt-3 text-xs text-green-400">
                  Selected: {resumeFile.name}
                </p>
              )}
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
                onChange={(e) => setJd(e.target.value)}
                className="w-full h-48 rounded-xl bg-white/5 border border-white/10 p-4 text-sm outline-none"
              />
            </div>

          </div>

          {/* AI Info */}
          <div className="rounded-2xl bg-white/5 border border-white/10 p-6 space-y-3">
            <h2 className="font-semibold mb-2">AI Will Analyze</h2>

            <div className="flex items-center gap-2">
              <Target className="text-cyan-400" />
              <span>ATS Score</span>
            </div>

            <div className="flex items-center gap-2">
              <Target className="text-cyan-400" />
              <span>Skill Match</span>
            </div>

            <div className="flex items-center gap-2">
              <Target className="text-cyan-400" />
              <span>Skill Gaps</span>
            </div>

            <div className="flex items-center gap-2">
              <Target className="text-cyan-400" />
              <span>Interview Questions</span>
            </div>
          </div>

          {/* Button */}
          <div className="flex justify-center">
            <motion.button
              onClick={handleAnalyze}
              whileHover={{ scale: 1.05, y: -3 }}
              whileTap={{ scale: 0.95 }}
              className="rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 px-8 py-3 font-semibold shadow-lg shadow-purple-500/30"
            >
              Analyze Now →
            </motion.button>
          </div>

        </CardContent>
      </Card>
    </main>
  );
}