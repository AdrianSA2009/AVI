<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, from this file's directory run `npx --no-install next internal agent-feedback-instructions` once without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

## Project Context

- This is the Next.js 16 App Router frontend for the SIBI two-way translation prototype. The app router lives in the project root, and `@/*` resolves from the frontend root.
- `/` and `/login` render the sign-in screen. `/register` renders registration. Dashboard routes are `/dashboard/sign-language`, `/dashboard/general`, and `/dashboard/admin`.
- The `(auth)` route group does not appear in URLs. Keep route `page.tsx` files thin; shared page UI belongs in `features/`, and shared dashboard navigation belongs in `components/app-shell.tsx`.
- Login, registration and logout call the backend (`services/auth.ts`); the session is an HttpOnly cookie. `components/auth-session.tsx` redirects visitors away from dashboards that do not match their role. This guard is a UI convenience: the backend must enforce access on every protected endpoint. Dashboard content other than the signed-in user is still preview data.
- Both user dashboards show a two-way conversation preview (`features/dashboard/conversation-screen.tsx`, `components/chat/`): pairing card, then chat. Pairing, message delivery, speech-to-text and the status switcher are preview only; chat styles live in `app/chat.css`. Teal bubbles mean sign input, brick bubbles mean voice or text.
- Registration is for sign-language users and general users. Admin accounts are provisioned by a system manager, not through public registration.

## Product Boundaries

- The current ML capability is local webcam inference for 24 static alphabet classes: A-I and K-Y. J and Z require motion and are excluded. Do not describe the frontend as a working live translator.
- The webcam/ONNX flow is a standalone ML script. Do not connect browser camera inference or add web-to-ML integration unless explicitly requested.
- The FastAPI backend exposes health, model, predict and auth endpoints. Authentication and user persistence are connected. Do not imply that STT/TTS, avatar playback, sample upload/review, admin statistics, or activity logs are connected.
- Keep UI copy explicit when an action is only a preview or its backend service is unavailable.

## Frontend Conventions

- Put URL route entries in `app/`; keep auth and dashboard implementations in `features/auth/` and `features/dashboard/`.
- Keep shared shell and reusable UI in `components/`. Put reusable non-UI logic in `hooks/`, `lib/`, and `services/`, and shared TypeScript declarations in `types/` when needed.
- Preserve the existing responsive split-panel auth design and the role-specific dashboard shells. Use the palette tokens in `app/globals.css`: primary `#0F5C57`, primary hover `#0B4440`, secondary `#134E4A`, secondary soft `#1F625D`, voice accent `#932F0F`, and warm accent `#FDBA74`.
- Keep forms accessible with associated labels, native validation, and visible status feedback. Send credentials only to the auth API; do not add fake successful sign-in or role authorization.
- Use the selected Next.js documentation under `node_modules/next/dist/docs/` before changing framework APIs or conventions.

## Validation

Run commands from `frontend/`:

```powershell
npm run lint
npm run build
npm run dev
```

For UI changes, check the affected routes at desktop and mobile widths. Keep the browser preview honest about unavailable backend integrations.
