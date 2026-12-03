"use client";

import { useEffect, useState } from "react";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  RadialBarChart,
  RadialBar,
} from "recharts";

function getQuestionText(q: unknown): string {
  if (typeof q === "string") return q;
  if (!q || typeof q !== "object") return "";

  const item = q as Record<string, unknown>;
  const text =
    item.question ??
    item.text ??
    item.q ??
    item.Question ??
    Object.values(item).find((v) => typeof v === "string");

  return typeof text === "string" ? text : "";
}

function getQuestions(data: Record<string, unknown>): unknown[] {
  const raw = data.questions;

  if (Array.isArray(raw)) return raw;

  // Backward compatibility: older API stored { questions: [...] } here
  if (raw && typeof raw === "object" && Array.isArray((raw as { questions?: unknown[] }).questions)) {
    return (raw as { questions: unknown[] }).questions;
  }

  return [];
}

export default function ResultPage() {
  const [data, setData] = useState<any>(null);
  const [selectedType, setSelectedType] = useState("All");

  useEffect(() => {
    const stored = localStorage.getItem("hireiq_result");
    if (stored) setData(JSON.parse(stored));
  }, []);

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center text-white">
        Loading...
      </div>
    );
  }

  const pieData = [
    { name: "Matched", value: data.matched_skills?.length || 0 },
    { name: "Missing", value: data.missing_skills?.length || 0 },
  ];

  const questions = getQuestions(data);
  const types = ["All", "Technical", "Project-based", "Skill-gap"];
  const filteredQuestions =
  selectedType === "All"
    ? questions
    : questions.filter((q) => {
        if (typeof q === "object" && q !== null) {
          return q.type === selectedType;
        }
        return false;
      });

  const atsData = [
    {
      name: "ATS",
      value: data.ats_score || 0,
      fill: "#6366F1",
    },
  ];

  return (
    <main className="min-h-screen bg-[#020617] text-white px-6 py-10 relative overflow-hidden">

      {/* Glow BG */}
      <div className="absolute top-0 left-0 w-96 h-96 bg-purple-500/20 blur-3xl rounded-full" />
      <div className="absolute bottom-0 right-0 w-96 h-96 bg-cyan-500/20 blur-3xl rounded-full" />

      {/* HEADER */}
      <h1 className="text-4xl font-bold mb-10 text-center">
        Your AI Analysis Report
      </h1>

      {/* TOP SECTION */}
      <div className="grid md:grid-cols-2 gap-10 mb-16">

        {/* ATS SEMICIRCLE */}
        <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl p-8 flex flex-col items-center">

          <p className="text-slate-400 mb-4">ATS Score</p>

          <div className="w-full h-64">
            <ResponsiveContainer>
              <RadialBarChart
                cx="50%"
                cy="100%"
                innerRadius="80%"
                outerRadius="100%"
                startAngle={180}
                endAngle={0}
                data={atsData}
              >
                <RadialBar dataKey="value" cornerRadius={10} fill="#6366F1" />
              </RadialBarChart>
            </ResponsiveContainer>
          </div>

          <h2 className="text-5xl font-bold -mt-10">
            {data.ats_score}
          </h2>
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
        </div>

      </div>

      {/* SKILLS */}
      <div className="grid md:grid-cols-2 gap-8 mb-12">

        <div className="bg-white/5 border border-white/10 rounded-3xl p-6">
          <h2 className="text-green-400 mb-4 font-semibold">Matched Skills</h2>
          {Array.isArray(data.matched_skills) &&
            data.matched_skills.map((s: string, i: number) => (
              <div key={i} className="bg-green-500/10 px-3 py-1 rounded-lg text-sm mb-2">
                {s}
              </div>
            ))}
        </div>

        <div className="bg-white/5 border border-white/10 rounded-3xl p-6">
          <h2 className="text-red-400 mb-4 font-semibold">Missing Skills</h2>
          {Array.isArray(data.missing_skills) &&
            data.missing_skills.map((s: string, i: number) => (
              <div key={i} className="bg-red-500/10 px-3 py-1 rounded-lg text-sm mb-2">
                {s}
              </div>
            ))}
        </div>

      </div>

      {/* SWOT */}
      <div className="grid md:grid-cols-2 gap-6 mb-12">

        {["strengths", "weaknesses", "opportunities", "threats"].map((key, idx) => {
          const colors = ["green", "red", "blue", "yellow"];
          return (
            <div key={key} className="bg-white/5 rounded-3xl p-6 border border-white/10">
              <h3 className={`text-${colors[idx]}-400 mb-3 font-semibold capitalize`}>
                {key}
              </h3>

              {Array.isArray(data[key]) ? (
                data[key].map((item: string, i: number) => (
                  <p key={i} className="text-sm">{item}</p>
                ))
              ) : (
                <p className="text-sm text-slate-400">No data</p>
              )}

            </div>
          );
        })}

      </div>

      {/* QUESTIONS (FIXED) */}
      <div className="bg-white/5 border border-white/10 rounded-3xl p-6 mb-12">
        <h2 className="mb-4 font-semibold">Interview Questions</h2>

        <div className="flex flex-wrap gap-3 mb-6">
  {types.map((type) => (
    <div
      key={type}
      onClick={() => setSelectedType(type)}
      className={`
        px-4 py-2 rounded-full text-sm cursor-pointer transition-all duration-300

        ${
          selectedType === type
            ? "bg-purple-500 text-white scale-105 shadow-lg shadow-purple-500/30"
            : "bg-white/5 text-slate-300 hover:bg-purple-500/20 hover:scale-105"
        }
      `}
    >
      {type}
    </div>
  ))}
</div>

        <div className="max-h-64 overflow-y-auto space-y-3">

          {questions.length > 0 ? (
            filteredQuestions.map((q: unknown, i: number) => {
              const text = getQuestionText(q);
              const level =
                q && typeof q === "object"
                  ? (q as { level?: string }).level
                  : undefined;

              if (!text) return null;

              return (
                <div key={i} className="bg-white/5 p-3 rounded-xl">
                  <p className="text-sm text-slate-100">{text}</p>
                  {level && (
                    <span className="text-xs text-slate-400">{level}</span>
                  )}
                </div>
              );
            })
          ) : (
            <p className="text-sm text-slate-400">
              No questions available
            </p>
          )}

        </div>
      </div>

      {/* ADVICE */}
      <div className="bg-white/5 border border-white/10 rounded-3xl p-6">
        <h2 className="mb-3 font-semibold">Career Advice</h2>
        <p className="text-slate-300">
          {data.advice || "No advice available"}
        </p>
      </div>

    </main>
  );
}
