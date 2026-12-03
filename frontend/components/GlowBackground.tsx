"use client";

export default function GlowBackground() {
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden bg-[#020617]">
      <div className="absolute top-[-200px] right-[-150px] h-[500px] w-[500px] rounded-full bg-indigo-600/20 blur-[120px]" />
      
      <div className="absolute bottom-[-200px] left-[-150px] h-[500px] w-[500px] rounded-full bg-cyan-500/20 blur-[120px]" />

      <div className="absolute top-[40%] left-[40%] h-[300px] w-[300px] rounded-full bg-purple-600/10 blur-[100px]" />
    </div>
  );
}