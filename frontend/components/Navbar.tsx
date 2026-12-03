"use client";

export default function Navbar() {
  return (
    <nav className="mx-auto mt-6 flex w-[90%] max-w-6xl items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-6 py-4 backdrop-blur-xl">

      <div>
        <h1 className="text-xl font-bold text-white">
          HireIQ
        </h1>
        <p className="text-xs text-slate-400">
          AI Resume Intelligence
        </p>
      </div>


      <div className="hidden gap-8 text-sm text-slate-300 md:flex">
        <span className="cursor-pointer hover:text-white">
          Features
        </span>

        <span className="cursor-pointer hover:text-white">
          How it works
        </span>

        <span className="cursor-pointer hover:text-white">
          Demo
        </span>
      </div>


      <button className="rounded-xl bg-gradient-to-r from-indigo-500 to-purple-500 px-5 py-2 text-sm font-semibold text-white shadow-lg shadow-indigo-500/30">
        Get Started
      </button>

    </nav>
  );
}