"use client";

import { useRouter } from "next/navigation";

export default function StudentPage() {
  const router = useRouter();

  return (
    <main className="min-h-screen bg-[#020617] text-white flex items-center justify-center px-6">

      <div className="w-full max-w-5xl text-center">

        <h1 className="text-4xl font-bold mb-4">
          Choose Analysis Type
        </h1>

        <p className="text-slate-400 mb-10">
          How do you want HireIQ to analyze your profile?
        </p>


        <div className="grid md:grid-cols-2 gap-8">

          {/* MANUAL */}
          <div
            onClick={() => router.push("/analyze/manual")}
            className="
              cursor-pointer
              rounded-3xl
              border border-white/10
              bg-white/5
              p-10
              backdrop-blur-xl
              hover:scale-105
              hover:bg-white/10
              transition
            "
          >
            <h2 className="text-2xl font-semibold mb-3">
              📄 Manual Analysis
            </h2>

            <p className="text-slate-400">
              Paste your resume and job description manually
              for precise matching.
            </p>
          </div>


          {/* SMART */}
          <div
            onClick={() => router.push("/analyze/smart")}
            className="
              rounded-3xl
              border border-white/10
              bg-white/5
              p-10
              backdrop-blur-xl
              opacity-40
              cursor-not-allowed
            "
          >
            <h2 className="text-2xl font-semibold mb-3">
              🏢 Smart Analysis
            </h2>

            <p className="text-slate-400">
              Select company and role. AI auto-generates job requirements.
            </p>

            <p className="mt-4 text-xs text-purple-400">
              Coming Soon
            </p>
          </div>

        </div>

      </div>

    </main>
  );
}