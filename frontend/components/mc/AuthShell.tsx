import Panel from "./Panel";

const LEVELS = [
  { level: "L1", role: "Student", how: "Sign up yourself" },
  { level: "L2", role: "Recruiter", how: "Account from your college's T&P cell" },
  { level: "L3", role: "Coordinator", how: "Created by an existing coordinator" },
];

/** Two-column frame for sign-in and sign-up: big type and access levels left, form right. */
export default function AuthShell({
  kicker,
  title,
  formTitle,
  children,
}: {
  kicker: string;
  title: React.ReactNode;
  formTitle: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto grid max-w-7xl gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_minmax(0,30rem)] lg:gap-16 lg:py-20">
      <div className="flex flex-col justify-between gap-12">
        <div>
          <p className="label">
            <span className="text-accent">■</span> {kicker}
          </p>
          <h1 className="display mt-6 text-[clamp(3.5rem,9vw,8rem)]">{title}</h1>
        </div>

        <div className="hidden lg:block">
          <p className="label mb-3">Access levels</p>
          <table className="w-full border-y border-line text-sm">
            <tbody className="divide-y divide-line">
              {LEVELS.map((l) => (
                <tr key={l.level}>
                  <td className="num w-12 py-3 text-accent">{l.level}</td>
                  <td className="w-36 py-3 text-ink">{l.role}</td>
                  <td className="py-3 text-dim">{l.how}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-faint">Your role comes from your account, so there is no role picker to get wrong.</p>
        </div>
      </div>

      <Panel index="AUTH" title={formTitle} aside="encrypted · argon2id" className="self-start">
        {children}
      </Panel>
    </main>
  );
}
