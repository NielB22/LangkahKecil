import { useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { ChevronLeft, ChevronRight, LogOut } from "lucide-react";
import ActivityCard from "../components/ActivityCard.jsx";
import ActivityLoader from "../components/ActivityLoader.jsx";

const controlClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-sm text-zinc-700 hover:bg-zinc-100 disabled:cursor-not-allowed";

function Presenter({ activity }) {
  const [mode, setMode] = useState("single");
  const [index, setIndex] = useState(0);
  const contentRef = useRef(null);
  const total = activity.steps.length;

  function resetScroll() {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }

  function changeMode(nextMode) {
    setMode(nextMode);
    resetScroll();
  }

  function move(direction) {
    setIndex((current) =>
      Math.max(0, Math.min(total - 1, current + direction)),
    );
    resetScroll();
  }

  return (
    <section
      aria-label="Presentasi aktivitas"
      className="presenter flex h-dvh min-w-0 flex-col"
    >
      {/* Area materi memiliki scroll sendiri. */}
      <div
        ref={contentRef}
        role="region"
        aria-label="Kartu aktivitas"
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 py-6 sm:py-8"
      >
        <h1 className="mb-6 text-xl font-semibold text-ink wrap-anywhere sm:text-2xl">
          {activity.title}
        </h1>

        {mode === "all" ? (
          <ol className="grid items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3">
            {activity.steps.map((step, position) => (
              <li key={step.id} className="min-w-0">
                <ActivityCard
                  step={step}
                  number={position + 1}
                  headingAs="h2"
                  collapsibleHelp={false}
                />
              </li>
            ))}
          </ol>
        ) : (
          <div className="presentation-single mx-auto w-full">
            <ActivityCard
              key={activity.steps[index].id}
              step={activity.steps[index]}
              number={index + 1}
              large
              collapsibleHelp={false}
            />
          </div>
        )}
      </div>

      {/* HUD tetap terlihat tanpa menutupi kartu. */}
      <div
        className="flex shrink-0 justify-end pt-3"
        style={{
          paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
        }}
      >
        <aside
          aria-label="Kontrol presentasi untuk guru"
          className="w-full max-w-72 rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm"
        >
          <div className="flex items-center gap-1">
            <div
              role="group"
              aria-label="Mode tampilan"
              className="flex flex-1 gap-1"
            >
              {[
                ["all", "Semua", "Tampilkan semua kartu"],
                ["single", "Satu", "Tampilkan satu kartu per langkah"],
              ].map(([value, label, description]) => (
                <button
                  key={value}
                  type="button"
                  title={description}
                  aria-label={description}
                  aria-pressed={mode === value}
                  onClick={() => changeMode(value)}
                  className={`${controlClass} flex-1 ${
                    mode === value
                      ? "bg-zinc-100 font-semibold underline underline-offset-4"
                      : ""
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <span
              aria-hidden="true"
              className="mx-1 h-5 w-px bg-zinc-200"
            />

            <Link
              to={`/activities/${encodeURIComponent(activity.id)}`}
              aria-label="Keluar presentasi"
              title="Keluar presentasi"
              className={`${controlClass} presentation-exit`}
            >
              <LogOut size={18} aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-1 flex items-center justify-between gap-2">
            {mode === "single" && (
              <button
                type="button"
                onClick={() => move(-1)}
                disabled={index === 0}
                aria-label="Langkah sebelumnya"
                title="Langkah sebelumnya"
                className={controlClass}
              >
                <ChevronLeft size={20} aria-hidden="true" />
              </button>
            )}

            <p
              role="status"
              className="flex min-h-11 flex-1 items-center justify-center text-sm text-zinc-600 tabular-nums"
            >
              {mode === "all"
                ? `${total} kartu`
                : `${index + 1} / ${total}`}
            </p>

            {mode === "single" && (
              <button
                type="button"
                onClick={() => move(1)}
                disabled={index === total - 1}
                aria-label="Langkah berikutnya"
                title="Langkah berikutnya"
                className={controlClass}
              >
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}

export default function PresentationPage() {
  const { id } = useParams();

  return (
    <ActivityLoader key={id} id={id}>
      {(activity) => (
        <Presenter key={activity.id} activity={activity} />
      )}
    </ActivityLoader>
  );
}
