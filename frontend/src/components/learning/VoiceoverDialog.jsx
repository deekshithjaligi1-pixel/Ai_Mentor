import { useId, useMemo, useState } from "react";
import { Check, RefreshCw, Sparkles, UserRound, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import OverlaySurface from "./OverlaySurface";

const SPEECH_RATE_OPTIONS = [
  { value: "-20%", label: "0.8x (-20%)" },
  { value: "-10%", label: "0.9x (-10%)" },
  { value: "+0%", label: "1.0x (Normal)" },
  { value: "+10%", label: "1.1x (+10%)" },
  { value: "+20%", label: "1.2x (+20%)" },
  { value: "+30%", label: "1.3x (+30%)" },
];

const SPEECH_PITCH_OPTIONS = [
  { value: "-10Hz", label: "Lower (-10Hz)" },
  { value: "-5Hz", label: "Slightly lower (-5Hz)" },
  { value: "+0Hz", label: "Normal (+0Hz)" },
  { value: "+5Hz", label: "Slightly higher (+5Hz)" },
  { value: "+10Hz", label: "Higher (+10Hz)" },
];

const DEFAULT_SETTINGS = {
  language: "English",
  voice_id: "",
  speech_rate: "+0%",
  speech_pitch: "+0Hz",
};

export default function VoiceoverDialog({
  voices,
  selected,
  onApply,
  onClose,
  ttsVoices,
  ttsVoicesLoading = false,
  ttsVoicesError = null,
  onRetryTtsVoices,
  voiceSettings,
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(voices.includes(selected) ? selected : null);
  const [draftSettings, setDraftSettings] = useState(() => ({
    ...DEFAULT_SETTINGS,
    ...voiceSettings,
  }));
  const id = useId();
  const hasVoiceSettings = Boolean(voiceSettings);

  const availableLanguages = useMemo(() => {
    const langs = new Set(["English"]);
    if (Array.isArray(ttsVoices)) {
      for (const entry of ttsVoices) {
        if (entry?.language) langs.add(entry.language);
      }
    }
    if (draftSettings.language) langs.add(draftSettings.language);
    return Array.from(langs);
  }, [ttsVoices, draftSettings.language]);

  const filteredTtsVoices = useMemo(() => {
    if (!Array.isArray(ttsVoices)) return [];
    if (!draftSettings.language) return ttsVoices;
    return ttsVoices.filter(
      (entry) => entry?.language?.toLowerCase() === draftSettings.language.toLowerCase(),
    );
  }, [ttsVoices, draftSettings.language]);

  const handleLanguageChange = (nextLanguage) => {
    setDraftSettings((prev) => {
      const stillValid = Array.isArray(ttsVoices)
        ? ttsVoices.some(
            (entry) =>
              entry?.voice_id === prev.voice_id &&
              entry?.language?.toLowerCase() === nextLanguage.toLowerCase(),
          )
        : false;
      return {
        ...prev,
        language: nextLanguage,
        voice_id: stillValid ? prev.voice_id : "",
      };
    });
  };

  return (
    <OverlaySurface labelledBy={`${id}-title`} onClose={onClose}>
      <header className="lw-surface-header">
        <span className="lw-icon-tile lw-icon-tile--ai">
          <Sparkles size={20} aria-hidden="true" />
        </span>
        <div className="lw-grow">
          <h2 id={`${id}-title`}>{t("learning.select_ai_voiceover")}</h2>
          <p>{t("learning.ai_celebrity_subtitle")}</p>
        </div>
        <button
          type="button"
          className="lw-icon-button"
          aria-label={t("learning.workspace.close")}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      <div
        className="lw-voice-list"
        role="radiogroup"
        aria-label={t("learning.select_ai_voiceover")}
      >
        {voices.map((voice) => (
          <label key={voice} className={`lw-voice-row ${draft === voice ? "is-selected" : ""}`}>
            <span className="lw-icon-tile">
              <UserRound size={19} aria-hidden="true" />
            </span>
            <span className="lw-grow">{voice}</span>
            <input
              className="lw-voice-input"
              type="radio"
              name={id}
              value={voice}
              checked={draft === voice}
              onChange={() => setDraft(voice)}
            />
            <span className="lw-voice-indicator" aria-hidden="true">
              {draft === voice && <Check size={13} strokeWidth={3} />}
            </span>
          </label>
        ))}
      </div>
      {hasVoiceSettings && (
        <section
          className="lw-voice-settings"
          aria-label={t("learning.voice_settings.heading", "Voice Settings")}
        >
          <div className="lw-voice-settings-grid">
            <label className="lw-voice-field">
              <span>{t("learning.voice_settings.language", "Language")}</span>
              <select
                value={draftSettings.language}
                onChange={(e) => handleLanguageChange(e.target.value)}
              >
                {availableLanguages.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </label>
            <label className="lw-voice-field">
              <span>{t("learning.voice_settings.tts_voice", "AI Voice")}</span>
              <select
                value={draftSettings.voice_id}
                disabled={ttsVoicesLoading || Boolean(ttsVoicesError)}
                onChange={(e) =>
                  setDraftSettings((prev) => ({ ...prev, voice_id: e.target.value }))
                }
              >
                <option value="">
                  {ttsVoicesLoading
                    ? t("learning.voice_settings.loading", "Loading voices...")
                    : t("learning.voice_settings.default_voice", "Default voice")}
                </option>
                {filteredTtsVoices.map((entry) => (
                  <option key={entry.voice_id} value={entry.voice_id}>
                    {entry.name} ({entry.accent}, {entry.gender})
                  </option>
                ))}
              </select>
            </label>
            <label className="lw-voice-field">
              <span>{t("learning.voice_settings.speech_rate", "Speech Rate")}</span>
              <select
                value={draftSettings.speech_rate}
                onChange={(e) =>
                  setDraftSettings((prev) => ({ ...prev, speech_rate: e.target.value }))
                }
              >
                {SPEECH_RATE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="lw-voice-field">
              <span>{t("learning.voice_settings.speech_pitch", "Speech Pitch")}</span>
              <select
                value={draftSettings.speech_pitch}
                onChange={(e) =>
                  setDraftSettings((prev) => ({ ...prev, speech_pitch: e.target.value }))
                }
              >
                {SPEECH_PITCH_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {ttsVoicesError && (
            <div className="lw-voice-status lw-voice-status--error" role="status">
              <span>
                {t(
                  "learning.voice_settings.load_error",
                  "Could not load voice catalogue. Default voice will be used.",
                )}
              </span>
              {onRetryTtsVoices && (
                <button
                  type="button"
                  className="lw-button lw-button--quiet"
                  onClick={onRetryTtsVoices}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>{t("common.retry", "Retry")}</span>
                </button>
              )}
            </div>
          )}
          {!ttsVoicesLoading && !ttsVoicesError && filteredTtsVoices.length === 0 && (
            <p className="lw-voice-status" role="status">
              {t(
                "learning.voice_settings.empty",
                "No voices available for this language. Default voice will be used.",
              )}
            </p>
          )}
        </section>
      )}
      <footer className="lw-surface-footer">
        <button type="button" className="lw-button lw-button--quiet" onClick={onClose}>
          {t("common.cancel")}
        </button>
        <button
          type="button"
          className="lw-button lw-button--primary"
          disabled={!voices.includes(draft)}
          onClick={() => {
            if (!voices.includes(draft)) return;
            if (hasVoiceSettings) {
              onApply(draft, draftSettings);
            } else {
              onApply(draft);
            }
            onClose();
          }}
        >
          {t("learning.workspace.apply_voice")}
        </button>
      </footer>
    </OverlaySurface>
  );
}
