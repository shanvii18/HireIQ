import { ImageResponse } from "next/og";

// Link preview (LinkedIn, WhatsApp, X): 1200x630 in the console design.
// Built at build time; uses the default font so no font file is shipped.
export const alt = "HireIQ: campus placement console for students, recruiters and coordinators";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const C = { bg: "#0b0d0c", panel: "#111413", line: "#242a27", ink: "#e6e6e6", dim: "#8f9a94", accent: "#c6ff3d" };

export default function Image() {
  const roles = ["Student", "Recruiter", "Coordinator"];
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 64,
          background: C.bg,
          backgroundImage: `linear-gradient(${C.line} 1px, transparent 1px), linear-gradient(90deg, ${C.line} 1px, transparent 1px)`,
          backgroundSize: "60px 60px",
          color: C.ink,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 30, height: 30, background: C.accent }} />
          <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: 2 }}>HIREIQ</div>
          <div style={{ marginLeft: 24, fontSize: 22, color: C.dim, letterSpacing: 4 }}>CAMPUS PLACEMENT CONSOLE</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 96, fontWeight: 800, lineHeight: 1, letterSpacing: -2 }}>Placement season,</div>
          <div style={{ display: "flex", alignItems: "flex-end", fontSize: 96, fontWeight: 800, lineHeight: 1.05 }}>
            on one screen
            <div style={{ width: 40, height: 76, marginLeft: 14, marginBottom: 6, background: C.accent }} />
          </div>
          <div style={{ marginTop: 28, fontSize: 30, color: C.dim }}>
            Resume-to-JD scores with the arithmetic shown. Try it free, no account needed.
          </div>
        </div>
        <div style={{ display: "flex", gap: 16 }}>
          {roles.map((r, i) => (
            <div
              key={r}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "14px 22px",
                border: `2px solid ${i === 0 ? C.accent : C.line}`,
                background: C.panel,
                fontSize: 26,
                color: i === 0 ? C.accent : C.ink,
              }}
            >
              <span style={{ color: C.accent }}>{`0${i + 1}`}</span>
              {r}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
