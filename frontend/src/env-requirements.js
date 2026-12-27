const REQUIRED_ENV_VARS = [
  {
    key: "VITE_API_BASE_URL",
    hint: "Backend server URL (e.g. http://localhost:5000)",
  },
  {
    key: "VITE_FIREBASE_API_KEY",
    hint: "Firebase API key from your Firebase project settings",
  },
  {
    key: "VITE_FIREBASE_AUTH_DOMAIN",
    hint: "Firebase auth domain (e.g. your-project.firebaseapp.com)",
  },
  { key: "VITE_FIREBASE_PROJECT_ID", hint: "Firebase project ID" },
  {
    key: "VITE_FIREBASE_STORAGE_BUCKET",
    hint: "Firebase storage bucket (e.g. your-project.appspot.com)",
  },
  {
    key: "VITE_FIREBASE_MESSAGING_SENDER_ID",
    hint: "Firebase messaging sender ID",
  },
  { key: "VITE_FIREBASE_APP_ID", hint: "Firebase app ID" },
];

const PLACEHOLDER_PATTERNS = [
  /^your_/i,
  /^your-/i,
  /^<.+>$/,
  /^placeholder/i,
  /^changeme/i,
  /^xxx/i,
];

export function validateEnv(env) {
  const missing = [];
  const placeholders = [];

  for (const { key, hint } of REQUIRED_ENV_VARS) {
    const value = env[key];
    if (!value || value.trim() === "") {
      missing.push({ key, hint });
    } else if (PLACEHOLDER_PATTERNS.some((re) => re.test(value.trim()))) {
      placeholders.push({ key, hint });
    }
  }

  return { missing, placeholders };
}
