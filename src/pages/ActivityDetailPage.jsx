import { Link, useLocation, useNavigate, useParams } from "react-router";
import ActivityCard from "../components/ActivityCard.jsx";
import ActivityLoader from "../components/ActivityLoader.jsx";
import DeleteActivityButton from "../components/DeleteActivityButton.jsx";
import { ACTIVITY_TYPES } from "../features/activities/activityTypes.js";

export default function ActivityDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <ActivityLoader key={id} id={id}>
      {(activity) => {
        const category = ACTIVITY_TYPES.find(
          (item) => item.id === activity.type,
        );
        const path = `/activities/${encodeURIComponent(activity.id)}`;

        return (
          <section className="detail-page workspace-page">
            <Link
              to="/activities"
              className="inline-flex min-h-11 items-center text-forest underline"
            >
              Kembali ke Aktivitas Saya
            </Link>

            {location.state?.saved && (
              <p
                role="status"
                className="mt-4 rounded-xl bg-white p-4 text-forest"
              >
                Aktivitas berhasil disimpan.
              </p>
            )}

            <p className="mt-6 text-sm font-semibold text-forest">
              {category?.label ?? "Aktivitas lainnya"} · {activity.source === "ai" ? "AI" : "Arsip versi lama"}
            </p>
            <h1 className="page-title mt-2 wrap-anywhere">
              {activity.title}
            </h1>
            <p className="mt-3">{activity.steps.length} kartu aktivitas</p>
            {activity.source !== "ai" && (
              <p className="mt-4 rounded-xl border border-forest/20 bg-white p-4 text-sm">
                Aktivitas versi lama tetap dapat dibuka, dicetak, dan dipresentasikan.
                Untuk membuat materi baru, gunakan pembuat aktivitas AI.
              </p>
            )}
            {activity.generation?.textModel.startsWith("mock-") && (
              <p className="mt-4 rounded-xl border border-forest/20 bg-white p-4 text-sm">
                SIMULASI — aktivitas ini menggunakan contoh tetap, bukan hasil model AI asli.
              </p>
            )}

            <div className="mt-6 flex flex-wrap items-start gap-3">
              <Link
                to={activity.source === "ai" ? `${path}/edit` : "/activities/new"}
                className="inline-flex min-h-11 items-center rounded-lg bg-forest px-5 py-2 font-semibold text-white"
              >
                {activity.source === "ai" ? "Edit Aktivitas" : "Buat baru dengan AI"}
              </Link>
              <DeleteActivityButton
                activity={activity}
                onDeleted={() => navigate("/activities", { replace: true })}
              />
              <Link
                to={`${path}/print`}
                className="inline-flex min-h-11 items-center rounded-lg border border-forest/30 px-5 py-2 font-semibold text-forest"
              >
                Cetak Kartu
              </Link>
              <Link
                to={`${path}/present`}
                className="inline-flex min-h-11 items-center rounded-lg border border-forest/30 px-5 py-2 font-semibold text-forest"
              >
                Presentasikan
              </Link>
            </div>

            <h2 className="section-label mt-10">Urutan kartu</h2>
            <ol className="mt-5 grid gap-5 md:grid-cols-2">
              {activity.steps.map((step, index) => (
                <li key={step.id} className="min-w-0">
                  <ActivityCard step={step} number={index + 1} />
                </li>
              ))}
            </ol>
          </section>
        );
      }}
    </ActivityLoader>
  );
}
