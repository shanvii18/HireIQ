"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PieChart, Pie, Cell, ResponsiveContainer, RadialBarChart, RadialBar, PolarAngleAxis } from "recharts";
import { RESULT_STORAGE_KEY, type AnalyzeResponse, type QuestionType } from "@/lib/api";

type Filter = "All" | QuestionType;
const FILTERS: Filter[] = ["All", "Technical", "Project-based", "Skill-gap"];

// Tailwind only generates classes it can see in the source, so colours must be
// written out in full (a template like `text-${color}-400` would never render).
const SWOT = [
  { key: "strengths", label: "Strengths", color: "text-green-400" },
  { key: "weaknesses", label: "Weaknesses", color: "text-red-400" },
  { key: "opportunities", label: "Opportunities", color: "text-blue-400" },
  { key: "threats", label: "Threats", color: "text-yellow-400" },
] as const;

function loadResult(): AnalyzeResponse | null {
  try {
    const stored = localStorage.getItem(RESULT_STORAGE_KEY);
    return stored ? (JSON.parse(stored) as AnalyzeResponse) : null;
  } catch {
    return null;
  }
}

export default function ResultPage() {
  const [data, setData] = useState<AnalyzeResponse | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [selectedType, setSelectedType] = useState<Filter>("All");

  useEffect(() => {
    // localStorage only exists in the browser, so read it after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setData(loadResult());
    setLoaded(true);
  }, []);

  if (!loaded) {
    return <div className="min-h-screen flex items-center justify-center text-white">Loading...</div>;
  }

  if (!data) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 text-white">
        <p>No analysis found yet.</p>
        <Link href="/analyze/manual" className="rounded-xl bg-purple-600 px-5 py-2">
          Analyze a resume
        </Link>
      </div>
    );
  }

  const questions = data.questions ?? [];
  const filteredQuestions = selectedType === "All" ? questions : questions.filter((q) => q.type === selectedType);

  const pieData = [
    { name: "Matched", value: data.matched_skills?.length ?? 0 },
    { name: "Missing", value: data.missing_skills?.length ?? 0 },
  ];
  const atsData = [{ name: "ATS", value: data.ats_score ?? 0, fill: "#6366F1" }];

  return (
    <main className="min-h-screen bg-[#020617] text-white px-6 py-10 relative overflow-hidden">
      {/* Glow BG */}
      <div className="pointer-events-none absolute top-0 left-0 w-96 h-96 bg-purple-500/20 blur-3xl rounded-full" />
      <div className="pointer-events-none absolute bottom-0 right-0 w-96 h-96 bg-cyan-500/20 blur-3xl rounded-full" />

      <h1 className="text-4xl font-bold mb-4 text-center">Your AI Analysis Report</h1>
      {data.summary && <p className="mx-auto mb-10 max-w-3xl text-center text-slate-300">{data.summary}</p>}

      {/* TOP SECTION */}
      <div className="grid md:grid-cols-2 gap-10 mb-16">
        {/* ATS SEMICIRCLE */}
        <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-8 flex flex-col items-center">
          <p className="text-slate-400 mb-4">ATS Score</p>
          <div className="w-full h-64">
            <ResponsiveContainer>
              <RadialBarChart cx="50%" cy="100%" innerRadius="80%" outerRadius="100%" startAngle={180} endAngle={0} data={atsData}>
                {/* Fix the scale at 0-100 so the arc length matches the score. */}
                <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
                <RadialBar dataKey="value" cornerRadius={10} fill="#6366F1" background />
              </RadialBarChart>
            </ResponsiveContainer>
          </div>
          <h2 className="text-5xl font-bold -mt-10">{data.ats_score}</h2>
          <p className="mt-2 text-xs text-slate-400">
            Skill match {data.skill_match_percent}% · Text similarity {data.cosine_score}%
          </p>
        </div>

        {/* PIE */}
        <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-8">
          <p className="text-slate-400 mb-4">Skill Distribution</p>
          <div className="w-full h-64">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={pieData} dataKey="value" outerRadius={100} innerRadius={60}>
                  <Cell fill="#22D3EE" />
                  <Cell fill="#EC4899" />
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex justify-center gap-6 text-xs text-slate-300">
            <span className="text-cyan-400">● Matched {pieData[0].value}</span>
            <span className="text-pink-400">● Missing {pieData[1].value}</span>
          </div>
        </div>
      </div>

      {/* SKILLS */}
      <div className="grid md:grid-cols-2 gap-8 mb-12">
        <div className="bg-white/5 border border-white/10 rounded-3xl p-6">
          <h2 className="text-green-400 mb-4 font-semibold">Matched Skills</h2>
          {data.matched_skills.map((s) => (
            <div key={s} className="bg-green-500/10 px-3 py-1 rounded-lg text-sm mb-2">
              {s}
            </div>
          ))}
        </div>
        <div className="bg-white/5 border border-white/10 rounded-3xl p-6">
          <h2 className="text-red-400 mb-4 font-semibold">Missing Skills</h2>
          {data.missing_skills.map((s) => (
            <div key={s} className="bg-red-500/10 px-3 py-1 rounded-lg text-sm mb-2">
              {s}
            </div>
          ))}
        </div>
      </div>

      {/* SWOT */}
      <div className="grid md:grid-cols-2 gap-6 mb-12">
        {SWOT.map(({ key, label, color }) => {
          const items = data[key] ?? [];
          return (
            <div key={key} className="bg-white/5 rounded-3xl p-6 border border-white/10">
              <h3 className={`${color} mb-3 font-semibold`}>{label}</h3>
              {items.length > 0 ? (
                <ul className="list-disc space-y-1 pl-5">
                  {items.map((item, i) => (
                    <li key={i} className="text-sm">
                      {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-400">No data</p>
              )}
            </div>
          );
        })}
      </div>

      {/* QUESTIONS */}
      <div className="bg-white/5 border border-white/10 rounded-3xl p-6 mb-12">
        <h2 className="mb-4 font-semibold">Interview Questions</h2>

        <div className="flex flex-wrap gap-3 mb-6">
          {FILTERS.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setSelectedType(type)}
              className={`px-4 py-2 rounded-full text-sm transition-all duration-300 ${
                selectedType === type
                  ? "bg-purple-500 text-white scale-105 shadow-lg shadow-purple-500/30"
                  : "bg-white/5 text-slate-300 hover:bg-purple-500/20 hover:scale-105"
              }`}
            >
              {type}
            </button>
          ))}
        </div>

        <div className="max-h-64 overflow-y-auto space-y-3">
          {filteredQuestions.length > 0 ? (
            filteredQuestions.map((q, i) => (
              <div key={i} className="bg-white/5 p-3 rounded-xl">
                <p className="text-sm text-slate-100">{q.question}</p>
                <span className="text-xs text-slate-400">
                  {q.type}
                  {q.level ? ` · ${q.level}` : ""}
                </span>
              </div>
            ))
          ) : (
            <p className="text-sm text-slate-400">No questions available</p>
          )}
        </div>
      </div>

      {/* ADVICE */}
      <div className="bg-white/5 border border-white/10 rounded-3xl p-6">
        <h2 className="mb-3 font-semibold">Career Advice</h2>
        <p className="text-slate-300">{data.advice || "No advice available"}</p>
        <p className="mt-4 text-xs text-slate-500">AI provider: {data.llm_used}</p>
      </div>
    </main>
  );
}
