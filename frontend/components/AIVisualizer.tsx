"use client";

import { motion } from "framer-motion";

export default function AIVisualizer() {
  return (
    <div className="relative flex h-[500px] w-[450px] items-center justify-center">


      {/* Background Glow */}
      <div className="absolute h-60 w-60 rounded-full bg-indigo-500/30 blur-[120px]" />


      {/* Resume Card */}
      <motion.div
        animate={{ y: [0, -10, 0] }}
        transition={{
          duration: 4,
          repeat: Infinity,
        }}
        className="absolute left-0 top-8 w-60 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl"
      >

        <div className="flex items-center gap-2">
          <span>📄</span>
          <p className="text-sm text-white">
            Resume.pdf
          </p>
        </div>


        <div className="mt-5 space-y-3">

          <div className="h-2 rounded-full bg-white/20"/>
          <div className="h-2 w-4/5 rounded-full bg-white/20"/>
          <div className="h-2 w-3/5 rounded-full bg-white/20"/>

        </div>


        <p className="mt-5 text-xs text-cyan-300">
          ✓ Skills extracted
        </p>

      </motion.div>




      {/* Connection Line Left */}
      <motion.div
        animate={{
          opacity:[0.3,1,0.3]
        }}
        transition={{
          duration:2,
          repeat:Infinity
        }}
        className="absolute left-[180px] top-[180px] h-[2px] w-20 bg-gradient-to-r from-cyan-400 to-purple-500"
      />



      {/* AI Core */}
      <motion.div
        animate={{
          scale:[1,1.08,1],
          rotate:[0,360]
        }}
        transition={{
          scale:{
            duration:3,
            repeat:Infinity
          },
          rotate:{
            duration:20,
            repeat:Infinity,
            ease:"linear"
          }
        }}
        className="z-20 flex h-36 w-36 items-center justify-center rounded-full border border-cyan-300/30 bg-gradient-to-br from-cyan-400/20 via-indigo-500/40 to-purple-600/40 shadow-[0_0_60px_rgba(99,102,241,0.6)] backdrop-blur-xl"
      >

        <div className="text-center">

          <p className="text-3xl">
            ✨
          </p>

          <p className="text-xs text-white">
            AI ENGINE
          </p>

        </div>

      </motion.div>




      {/* Right Connection */}
      <motion.div
        animate={{
          opacity:[0.3,1,0.3]
        }}
        transition={{
          duration:2,
          repeat:Infinity
        }}
        className="absolute right-[170px] top-[180px] h-[2px] w-20 bg-gradient-to-r from-purple-500 to-cyan-400"
      />





      {/* ATS */}
      <motion.div
        animate={{ y:[0,10,0] }}
        transition={{
          duration:3,
          repeat:Infinity
        }}
        className="absolute right-0 top-24 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl"
      >

        <p className="text-xs text-slate-400">
          ATS Score
        </p>

        <p className="text-4xl font-bold">
          87
        </p>

      </motion.div>




      {/* Skills */}
      <motion.div
        animate={{ y:[0,-8,0] }}
        transition={{
          duration:3.5,
          repeat:Infinity
        }}
        className="absolute bottom-24 right-2 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-xl"
      >

        <p className="text-xs text-slate-400">
          Skill Match
        </p>

        <p className="text-3xl font-bold text-cyan-300">
          92%
        </p>

      </motion.div>



      {/* Role Fit */}
      <div className="absolute bottom-10 left-20 rounded-2xl border border-white/10 bg-white/5 px-5 py-3 backdrop-blur-xl">

        <p className="text-xs text-slate-400">
          Recommended Role
        </p>

        <p className="font-semibold text-purple-300">
          SDE Intern
        </p>

      </div>


    </div>
  );
}