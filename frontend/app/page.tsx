"use client";
import { motion } from "framer-motion";
import Navbar from "@/components/Navbar";
import GlowBackground from "@/components/GlowBackground";
import AIVisualizer from "@/components/AIVisualizer";
export default function Home() {
  return (
    <main className="min-h-screen overflow-hidden text-white">

      <GlowBackground />

      <Navbar />


      <section className="mx-auto flex min-h-[80vh] w-[90%] max-w-6xl items-center justify-between gap-10">

        {/* LEFT */}

        <div className="max-w-2xl">

          <p className="mb-5 inline-block rounded-full border border-cyan-400/20 bg-cyan-400/10 px-4 py-2 text-sm text-cyan-300">
            ✨ AI Powered Placement Intelligence
          </p>


          <h1 className="text-6xl font-bold leading-[1.05] tracking-tight">

            Know Your

            <br />

            <span className="bg-gradient-to-r from-white via-cyan-300 to-purple-500 bg-clip-text text-transparent">
              REAL
            </span>

            <br />

            Placement Readiness.

          </h1>


          <p className="mt-6 max-w-xl text-lg text-slate-400">
            Analyze your resume, match job descriptions,
            discover skill gaps and improve your placement chances
            with AI.
          </p>


          <div className="mt-8 flex gap-4">

            <motion.button
  onClick={() => window.location.href = "/role"}
  className="rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 px-7 py-3 font-semibold shadow-lg shadow-purple-500/30"
>
  Analyze Resume →
</motion.button>
            <button className="rounded-xl border border-white/10 bg-white/5 px-7 py-3 backdrop-blur-xl">
              View Demo
            </button>

          </div>


        </div>



        {/* RIGHT PLACEHOLDER */}

        <div className="hidden md:block">
          <AIVisualizer />
        </div>


      </section>


    </main>
  );
}