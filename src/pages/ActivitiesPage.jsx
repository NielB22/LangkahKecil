import { useState } from "react";
import { Link } from "react-router";
import { ArrowUpRight, BookOpen, Layers, Plus, Search } from "lucide-react";
import DeleteActivityButton from "../components/DeleteActivityButton.jsx";
import { activityRepository } from "../features/activities/activityRepository.js";
import { ACTIVITY_TYPES } from "../features/activities/activityTypes.js";

function loadActivities() {
  try {
    return {
      activities: activityRepository.listActivities(),
      error: null,
    };
  } catch (error) {
    return { activities: [], error: error.message };
  }
}

export default function ActivitiesPage() {
  const [result, setResult] = useState(loadActivities);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");

  const filtered = result.activities.filter((activity) =>
    activity.title
      .toLocaleLowerCase("id-ID")
      .includes(query.trim().toLocaleLowerCase("id-ID")),
  );

  function afterDelete(deleted) {
    setResult(loadActivities());
    setNotice(
      deleted
        ? "Aktivitas dihapus."
        : "Aktivitas tersebut sudah tidak tersedia.",
    );
  }

  return (
    <section className="library-page workspace-page">
      <div className="library-heading">
        <div><p className="eyebrow">Koleksi materi kelas</p><h1 className="page-title">Aktivitas Saya</h1><p>Kartu yang sudah disiapkan, siap digunakan kembali untuk kegiatan berikutnya.</p></div>
        <Link
          to="/activities/new"
          className="btn btn--primary"
        >
          <Plus size={18} aria-hidden="true" /> Buat aktivitas
        </Link>
      </div>

      <p className="mt-4 max-w-2xl text-sm leading-relaxed">
        Aktivitas tersimpan di browser ini. Data tidak otomatis
        tersinkron antarperangkat dan dapat hilang jika data situs dihapus.
      </p>

      <p role="status" className="mt-4 text-forest">
        {notice}
      </p>

      {result.error ? (
        <div className="mt-6 rounded-xl bg-red-50 p-5">
          <p role="alert" className="text-red-800">
            {result.error}
          </p>
          <button
            type="button"
            onClick={() => setResult(loadActivities())}
            className="mt-4 min-h-11 rounded-lg border px-4 py-2"
          >
            Coba Lagi
          </button>
        </div>
      ) : (
        <>
          <div className="library-tools"><div className="library-search">
            <label htmlFor="activity-search" className="font-semibold">
              Cari judul aktivitas
            </label>
            <div><Search size={18} aria-hidden="true" /><input
              id="activity-search"
              type="search"
              placeholder="Tulis judul aktivitas…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="mt-2 block min-h-12 w-full rounded-xl border border-forest/30 bg-white px-4 py-3"
            /></div>
          </div><p className="library-count">{filtered.length} aktivitas{query.trim() ? " ditemukan" : " tersimpan"}</p></div>

          {result.activities.length === 0 ? (
            <div className="library-empty">
              <Layers size={40} strokeWidth={1.3} aria-hidden="true" />
              <h2 className="text-xl font-bold">Belum ada aktivitas</h2>
              <p className="mt-3 leading-relaxed">
                Buat kartu kegiatan pertama, lalu simpan untuk
                digunakan kembali.
              </p>
              <Link
                to="/activities/new"
                className="btn btn--secondary"
              >
                Buat aktivitas pertama
              </Link>
            </div>
          ) : filtered.length === 0 ? (
            <p role="status" className="mt-8">
              Tidak ada aktivitas yang cocok dengan pencarian.
            </p>
          ) : (
            <ul className="mt-8 grid gap-5 md:grid-cols-2">
              {filtered.map((activity) => {
                const path =
                  `/activities/${encodeURIComponent(activity.id)}`;
                const category = ACTIVITY_TYPES.find(
                  (item) => item.id === activity.type,
                );

                return (
                  <li
                    key={activity.id}
                    className="library-card min-w-0 card"
                  >
                    <div className="library-card-top"><BookOpen size={24} strokeWidth={1.5} aria-hidden="true" /><span>{category?.label ?? "Aktivitas lainnya"} · {activity.source === "ai" ? "AI" : "Arsip"}</span></div>
                    <h2 className="mt-2 text-xl font-bold wrap-anywhere">
                      <Link to={path} className="hover:underline">
                        {activity.title}
                      </Link>
                    </h2>
                    <p className="activity-meta">
                      {activity.steps.length} kartu · Diperbarui{" "}
                      <time dateTime={activity.updatedAt}>
                        {new Date(activity.updatedAt).toLocaleString("id-ID")}
                      </time>
                    </p>

                    <div className="library-card-actions">
                      <Link
                        to={path}
                        className="btn btn--primary"
                      >
                        Buka kartu <ArrowUpRight size={16} aria-hidden="true" />
                      </Link>
                      <Link
                        to={activity.source === "ai" ? `${path}/edit` : "/activities/new"}
                        className="btn btn--secondary"
                      >
                        {activity.source === "ai" ? "Edit" : "Buat baru dengan AI"}
                      </Link>
                      <DeleteActivityButton
                        activity={activity}
                        onDeleted={afterDelete}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
