import { getAIServiceHeaders } from "../shared/server/ai-client.mjs";
import { existsSync } from "node:fs";

if (existsSync("backend/.env")) process.loadEnvFile("backend/.env");
try {
  const base = process.env.AISERVICE_URL || "http://127.0.0.1:8000";
  const response = await fetch(new URL("/docs", base), {
    headers: await getAIServiceHeaders(),
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  if (response.status !== 200 || !(await response.text()).includes("SwaggerUIBundle"))
    process.exitCode = 1;
} catch {
  console.error("Could not authenticate with the AI service. Check the backend OAuth settings.");
  process.exitCode = 1;
}
