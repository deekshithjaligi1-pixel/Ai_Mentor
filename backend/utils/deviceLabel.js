export const parseDeviceLabel = (userAgent = "") => {
  if (!userAgent || typeof userAgent !== "string") {
    return "Unknown device";
  }

  let browser = "Browser";

  // Detect iOS browsers before Safari because their User-Agent
  // strings also contain Safari identifiers.
  if (/EdgiOS\//i.test(userAgent)) browser = "Edge";
  else if (/CriOS\//i.test(userAgent)) browser = "Chrome";
  else if (/FxiOS\//i.test(userAgent)) browser = "Firefox";
  else if (/Edg\//i.test(userAgent)) browser = "Edge";
  else if (/Chrome\//i.test(userAgent) && !/Chromium/i.test(userAgent)) {
    browser = "Chrome";
  } else if (/Firefox\//i.test(userAgent)) {
    browser = "Firefox";
  } else if (/Safari\//i.test(userAgent) && !/Chrome\//i.test(userAgent)) {
    browser = "Safari";
  }

  let os = "Unknown OS";

  if (/Windows/i.test(userAgent)) os = "Windows";
  else if (/iPhone|iPad|iPod|iOS/i.test(userAgent)) os = "iOS";
  else if (/Android/i.test(userAgent)) os = "Android";
  else if (/Mac OS X|Macintosh/i.test(userAgent)) os = "macOS";
  else if (/Linux/i.test(userAgent)) os = "Linux";

  return `${browser} on ${os}`;
};
