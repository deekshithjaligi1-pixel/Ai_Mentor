import { useCallback, useEffect, useRef } from "react";
import { apiFetch } from "../lib/api";

const TRACKING_INTERVAL = 60 * 1000; // Save active study time every 60 seconds

/**
 * Format the current date as YYYY-MM-DD using the user's local timezone.
 * This avoids UTC date shifts when the backend groups sessions by calendar day.
 */
const getLocalDate = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

/**
 * Tracks active study time and records it through the analytics API.
 *
 * Usage:
 * const { startTracking, stopTracking } = useStudySessionTracker();
 */
const useStudySessionTracker = () => {
  const timerRef = useRef(null);
  const lastStartTimeRef = useRef(null);
  const elapsedSecondsRef = useRef(0);
  const isTrackingRef = useRef(false);
  const requestInProgressRef = useRef(false);

  /**
   * Save accumulated study time.
   *
   * The API expects `hours`, so elapsed seconds are converted to hours.
   * If a request fails, its time is restored instead of silently discarded.
   * A later interval or stop event can then retry the pending time.
   */
  const saveStudyTime = useCallback(async () => {
    if (requestInProgressRef.current || elapsedSecondsRef.current <= 0) {
      return;
    }

    requestInProgressRef.current = true;

    try {
      // Continue processing batches that accumulated while a request was pending.
      while (elapsedSecondsRef.current > 0) {
        const secondsToSave = elapsedSecondsRef.current;
        elapsedSecondsRef.current = 0;

        try {
          const response = await apiFetch("/api/analytics/study-session", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              hours: secondsToSave / 3600,
              date: getLocalDate(),
            }),
          });

          if (!response?.ok) {
            throw new Error("Study session could not be saved");
          }
        } catch {
          // Keep the unsaved time for a later retry.
          elapsedSecondsRef.current += secondsToSave;
          break;
        }
      }
    } finally {
      requestInProgressRef.current = false;
    }
  }, []);

  /**
   * Add time elapsed since the previous tracking checkpoint.
   */
  const accumulateTime = useCallback(() => {
    if (!isTrackingRef.current || lastStartTimeRef.current === null) {
      return;
    }

    const now = Date.now();
    const elapsedSeconds = (now - lastStartTimeRef.current) / 1000;

    if (elapsedSeconds > 0) {
      elapsedSecondsRef.current += elapsedSeconds;
    }

    lastStartTimeRef.current = now;
  }, []);

  /**
   * Start tracking only when the video is actually playing.
   * Repeated play/playing events do not create duplicate timers.
   */
  const startTracking = useCallback(() => {
    if (isTrackingRef.current) {
      return;
    }

    isTrackingRef.current = true;
    lastStartTimeRef.current = Date.now();

    timerRef.current = setInterval(() => {
      accumulateTime();
      void saveStudyTime();
    }, TRACKING_INTERVAL);
  }, [accumulateTime, saveStudyTime]);

  /**
   * Stop tracking and immediately attempt to save the remaining time.
   */
  const stopTracking = useCallback(() => {
    if (!isTrackingRef.current) {
      // A previous request may have failed and left time pending.
      void saveStudyTime();
      return;
    }

    accumulateTime();

    isTrackingRef.current = false;
    lastStartTimeRef.current = null;

    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    void saveStudyTime();
  }, [accumulateTime, saveStudyTime]);

  /**
   * Stop the timer when the hook's component unmounts.
   */
  useEffect(() => {
    return () => {
      if (isTrackingRef.current) {
        accumulateTime();
      }

      isTrackingRef.current = false;
      lastStartTimeRef.current = null;

      if (timerRef.current !== null) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }

      // Best-effort save. The API request may not finish if the page closes.
      void saveStudyTime();
    };
  }, [accumulateTime, saveStudyTime]);

  return {
    startTracking,
    stopTracking,
  };
};

export default useStudySessionTracker;
