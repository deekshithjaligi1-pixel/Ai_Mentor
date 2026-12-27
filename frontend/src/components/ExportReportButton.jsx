import { useState } from "react";
import { Download } from "lucide-react";
import toast from "react-hot-toast";

const ExportReportButton = ({ t }) => {
  const [status, setStatus] = useState("");

  const handleExport = () => {
    if (typeof window.print !== "function") {
      const message = t("analytics.export_error");
      setStatus(message);
      toast.error(message);
      return;
    }

    const originalTitle = document.title;
    const now = new Date();
    const reportDate = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("-");
    let restored = false;

    const restoreTitle = () => {
      if (restored) return;
      restored = true;
      document.title = originalTitle;
      setStatus("");
      window.removeEventListener("afterprint", restoreTitle);
    };

    document.title = `AI-Mentor-Report-${reportDate}`;
    window.addEventListener("afterprint", restoreTitle, { once: true });
    setStatus(t("analytics.export_preparing"));

    try {
      window.print();
    } catch {
      restoreTitle();
      const message = t("analytics.export_error");
      setStatus(message);
      toast.error(message);
    }
  };

  return (
    <div className="w-full sm:w-auto">
      <button
        type="button"
        onClick={handleExport}
        aria-label={t("analytics.export_report")}
        title={t("analytics.export_report")}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#00bea3] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#00a88f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00bea3] focus-visible:ring-offset-2 sm:w-auto"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        {t("analytics.export_report")}
      </button>

      <span className="sr-only" role="status" aria-live="polite">
        {status}
      </span>
    </div>
  );
};

export default ExportReportButton;
