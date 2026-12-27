async function checkHealth({ health, url, folder }) {
  try {
    const response = await fetch(health || url, {
      signal: AbortSignal.timeout(2500),
      redirect: "error",
    });
    if (response.status !== 200) return false;
    if (!health) return (await response.text()).includes('id="root"');
    const body = await response.json();
    return folder === "ai_service"
      ? body.message === "AI Lesson Generator Backend Running"
      : body.status === "ready";
  } catch {
    return false;
  }
}

module.exports = { checkHealth };
