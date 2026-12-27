# Troubleshooting

| Error                                                                          | Cause                                                  | Fix                                                                               |
| ------------------------------------------------------------------------------ | ------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `Missing STRIPE_SECRET_KEY environment variable`                               | `STRIPE_SECRET_KEY` not set                            | Set the Stripe variables or use `DISABLE_STRIPE=true` for local development       |
| `Missing Razorpay environment variables: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET` | Razorpay keys not set                                  | Set both or use `DISABLE_RAZORPAY=true` for local development                     |
| `Environment Variable Error — Frontend` and Vite exits                         | A `VITE_` variable is missing or still says `your_...` | Check `frontend/.env` against `.env.example`                                      |
| `Unable to connect: ... SequelizeConnectionRefusedError`                       | Database not reachable                                 | Check `NEON_DATABASE_URL`. For local Postgres, confirm the server is running      |
| `❌ GEMINI_API_KEY not found in .env`                                          | Wrong `.env` location or empty value                   | The file must be `ai_service/backend/.env`                                        |
| `❌ GROQ_API_KEY not found in .env`                                            | Groq key missing                                       | Get a free key at https://console.groq.com/keys                                   |
| `❌ Cloudinary credentials missing.`                                           | One of the three Cloudinary values is empty            | Configure all three for cloud delivery or use local AI output                     |
| AI module import error                                                         | Wrong interpreter or package root                      | Run `npm run setup:ai` and `npm run dev:ai` from the project root                 |
| `FFmpeg not found`                                                             | FFmpeg not installed or not on PATH                    | Install it, restart the terminal, then run `npm run setup:ai`                     |
| `Missing AI environment file`                                                  | `ai_service/backend/.env` does not exist               | Copy `.env.example` to `.env`, configure Gemini, then rerun setup                 |
| `GEMINI_API_KEY is not configured`                                             | Required Gemini key is empty or still a placeholder    | Add a real key without sharing it, then rerun setup                               |
| Redis warning or video jobs remain queued                                      | Redis/Memurai is not listening on port `6379`          | Start Redis/Memurai, then restart `npm run dev`                                   |
| A service is already running                                                   | The selected port already has a healthy service        | The root runner reuses healthy User/Admin API and WEB services automatically      |
| `Not allowed by CORS` in the browser console                                   | `FRONTEND_URL` does not match the browser address      | In `backend/.env`, set `FRONTEND_URL=http://localhost:5173`                       |
| Admin panel loads but every page is empty                                      | `VITE_API_BASE_URL` points to 5000                     | Set it to `http://localhost:5001` in `frontendAdmin/.env` and restart Vite        |
| Google login does nothing                                                      | Firebase keys missing or invalid                       | Check `FIREBASE_PRIVATE_KEY` in `backend/.env` — it must keep the `\n` characters |
| PowerShell blocks venv activation                                              | Execution policy                                       | Use the root commands. They invoke the virtual environment directly.              |

---

If a process already occupies a port, verify its identity before reusing it. For AI 401, 403 or 503 errors check [OAuth configuration](../ai_service/authentication.md). A missing database column after pulling changes calls for `npm run db:status` and `npm run db:migrate` against the intended database. Do not reset it.
