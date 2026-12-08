# HireIQ frontend

Next.js 16 (App Router) + TypeScript strict + Tailwind CSS 4. See the root [README](../README.md) for the whole project.

```powershell
npm install
Copy-Item .env.example .env.local   # NEXT_PUBLIC_API_URL, default http://localhost:8000
npm run dev                         # http://localhost:3000
npm test                            # Vitest unit tests for lib/
npm run typecheck; npm run lint; npm run build
```

- `app/globals.css` — design tokens ("Mission Control")
- `components/mc/` — Panel, Button, Meter, SegmentBar, StatusTag, Dropzone, TopBar
- `lib/` — API client, report logic, input validation (+ `*.test.ts`)
