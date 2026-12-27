import { validateEnv } from "./env-requirements.js";
const { missing, placeholders } = validateEnv(import.meta.env);
if (missing.length > 0) {
  // Throw — surfaces in terminal HMR output; nothing renders in the browser UI
  throw new Error(
    `[Env] Missing variable(s): ${missing.map(({ key }) => key).join(", ")}. ` +
      `Copy .env.example → .env, fill in the values, then restart the dev server.`,
  );
}

if (placeholders.length > 0) {
  throw new Error(
    `[Env] Placeholder value(s) detected: ${placeholders.map(({ key, hint }) => `${key} (hint: ${hint})`).join("; ")}. ` +
      `Replace them with real credentials in your .env file.`,
  );
}
