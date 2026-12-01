import { useCallback, useState } from "react";
import { Link, useParams } from "react-router";
import ActivityLoader from "../components/ActivityLoader.jsx";
import ActivityCard from "../components/ActivityCard.jsx";
import "../styles/print.css";

function PrintPreview({ activity }) {
    const [includeHelp, setIncludeHelp] = useState(true);
    const [imageStatuses, setImageStatuses] = useState({});

    const handleVisualStatus = useCallback((assetId, status) => {
      setImageStatuses((current) => {
        if (current[assetId] === status) return current;

        return {
          ...current,
          [assetId]: status,
        };
      });
    }, []);

    const imageSteps = activity.steps.filter(
      (step) => step.visual.kind !== "icon",
    );

    const pendingCount = imageSteps.filter((step) => {
      const status = imageStatuses[step.visual.assetId];
      return status !== "ready" && status !== "error";
    }).length;

    const failedCount = imageSteps.filter(
      (step) => imageStatuses[step.visual.assetId] === "error",
    ).length;

    const canPrint = pendingCount === 0;

    function handlePrint() {
      if (!canPrint) return;

      if (
        failedCount > 0 &&
        !window.confirm(
          `${failedCount} gambar tidak tersedia dan akan diganti ikon. Lanjutkan mencetak?`,
        )
      ) {
        return;
      }

      window.print();
        }

    return (
        <section className="print-page py-8">
            <div className="no-print mb-8 rounded-2xl border border-forest/20 bg-white p-5">
              <Link
                to={`/activities/${encodeURIComponent(activity.id)}`}
                className="inline-flex min-h-11 items-center text-forest underline"
              >
                Kembali ke aktivitas
              </Link>
        
            <div className="mt-4 flex flex-wrap items-center gap-5">
                <label className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={includeHelp}
                    onChange={(event) =>
                      setIncludeHelp(event.target.checked)
                    }
                    className="size-5 accent-forest"
                  />
                  Sertakan bantuan tambahan
                </label>

                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={!canPrint}
                  className="min-h-12 rounded-xl bg-forest px-5 py-3 font-semibold text-white disabled:cursor-wait disabled:opacity-50"
                >
                  {canPrint
                    ? "Cetak / Simpan PDF"
                    : `Menunggu ${pendingCount} gambar…`}
                </button>
            </div>

            <p role="status" className="mt-4 text-sm">
              {pendingCount > 0
                ? "Tunggu sampai seluruh gambar selesai dimuat."
                : failedCount > 0
                  ? `${failedCount} gambar tidak tersedia. Kartu menggunakan ikon pengganti.`
                  : "Kartu siap dicetak."}
            </p>

            <p className="mt-4 text-sm leading-relaxed">
              Pada dialog cetak, pilih kertas A4 dan orientasi Portrait.
              Untuk PDF, pilih tujuan Save as PDF. Nonaktifkan Headers
              and footers jika tidak ingin tanggal dan alamat website
              ikut tercetak.
            </p>
          </div>

          <div className="print-heading">
            <p className="text-sm font-semibold text-forest">
              LangkahKecil · Kartu Aktivitas
            </p>
            <h1 className="mt-2 text-3xl font-bold wrap-anywhere">
              {activity.title}
            </h1>
            <p className="mt-3">{activity.steps.length} langkah</p>
          </div>

          <ol className="print-cards mt-6 space-y-5">
            {activity.steps.map((step, index) => (
              <li key={step.id} className="print-card">
                <ActivityCard
                  step={{
                    ...step,
                    helpText: includeHelp ? step.helpText : "",
                  }}
                  number={index + 1}
                  headingAs="h2"
                  collapsibleHelp={false}
                  onVisualStatus={handleVisualStatus}
                />
              </li>
            ))}
          </ol>
        </section>
    );    
}

export default function PrintPage() {
  const { id } = useParams();

  return (
    <ActivityLoader key={id} id={id}>
      {(activity) => (
        <PrintPreview key={activity.id} activity={activity} />
      )}
    </ActivityLoader>
  );
}
