"use client";

import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { GraduationCap, Building2, ShieldCheck } from "lucide-react";
import { motion } from "framer-motion";

export default function RolePage() {
  const router = useRouter();

  const roles = [
    {
      title: "Student",
      description: "Upload resume, analyze ATS score, and find skill gaps.",
      icon: GraduationCap,
      route: "/student",
      active: true,
    },
    {
      title: "Recruiter",
      description: "Create job descriptions and rank candidate resumes.",
      icon: Building2,
      route: "/recruiter/dashboard",
      active: false,
    },
    {
      title: "Coordinator",
      description: "Manage campus placement insights and analytics.",
      icon: ShieldCheck,
      route: "/admin/dashboard",
      active: false,
    },
  ];

  return (
    <main className="relative min-h-screen flex flex-col items-center justify-center bg-[#020617] px-6 text-white overflow-hidden">

      {/* Background Glows */}
      <div className="absolute -top-32 -left-32 h-96 w-96 bg-purple-500/20 rounded-full blur-3xl" />
      <div className="absolute -bottom-32 -right-32 h-96 w-96 bg-cyan-500/20 rounded-full blur-3xl" />


      {/* Heading */}
      <div className="text-center mb-12">
        <h1 className="text-5xl font-bold tracking-tight">
          Choose Your Role
        </h1>

        <p className="text-slate-400 mt-3">
          Select how you want to use HireIQ
        </p>
      </div>


      {/* Cards */}
      <div className="grid md:grid-cols-3 gap-8 max-w-6xl w-full">

        {roles.map((role, i) => {
          const Icon = role.icon;

          return (
            <motion.div
              key={role.title}
              whileHover={{ scale: role.active ? 1.05 : 1 }}
              whileTap={{ scale: role.active ? 0.97 : 1 }}
              onClick={() => role.active && router.push(role.route)}
              className={`relative rounded-3xl cursor-pointer transition-all duration-300

                ${role.active
                  ? "bg-white/5 border border-white/10 hover:bg-white/10 backdrop-blur-xl"
                  : "bg-white/5 border border-white/10 opacity-40 cursor-not-allowed backdrop-blur-xl"
                }
              `}
            >

              {/* Glow border effect (only active) */}
              {role.active && (
                <div className="absolute inset-0 rounded-3xl bg-gradient-to-r from-indigo-500/20 via-purple-500/20 to-cyan-400/20 blur-xl opacity-0 hover:opacity-100 transition" />
              )}


              <Card className="bg-transparent border-none shadow-none">
                <CardContent className="p-10 flex flex-col items-center text-center relative z-10">

                  {/* Icon */}
                  <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 mb-6">
                    <Icon className="h-10 w-10 text-cyan-300" />
                  </div>


                  {/* Title */}
                  <h2 className="text-2xl font-semibold mb-3">
                    {role.title}
                  </h2>


                  {/* Description */}
                  <p className="text-sm text-slate-400 leading-relaxed">
                    {role.description}
                  </p>


                  {/* Badge */}
                  {!role.active && (
                    <span className="mt-5 text-xs text-purple-400">
                      Coming Soon
                    </span>
                  )}

                </CardContent>
              </Card>

            </motion.div>
          );
        })}

      </div>

    </main>
  );
}