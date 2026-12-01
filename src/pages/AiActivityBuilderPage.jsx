import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FileText, Image, Check, Layers } from "lucide-react";
import StepListEditor from "../components/StepListEditor.jsx";
import { AI_LIMITS } from "../features/activities/modelsV2.js";
import { validateActivityV2 } from "../features/activities/validatorsV2.js";
import { activityPersistence } from "../features/activities/activityPersistence.js";
import { createAiDraft, requestFromActivity, revisionFromSteps, reviewAiDraft } from "../features/ai/aiDraft.js";
import { parseTextRequest } from "../features/ai/textRequest.js";
import { textClient } from "../features/ai/textClient.js";
import { prepareImage } from "../features/media/prepareImage.js";
import { useDraftGuard } from "../hooks/useDraftGuard.js";
import { imageClient } from "../features/ai/imageClient.js";
import { attachGeneratedImage, imageTarget } from "../features/ai/imageDraft.js";
import { cancelImageProgress, planImageBatch, runImageQueue } from "../features/ai/imageQueue.js";

const initialForm = {
  title: "", gradeLevel: "tk-b", category: "custom", instruction: "",
  learningGoal: "", assistanceLevel: "step-by-step", materialsNotes: "", language: "id-ID",
};

const fields = [
  { name: "title", label: "Judul aktivitas", max: 100, required: true },
  { name: "gradeLevel", label: "Jenjang", options: [
    ["tk-a", "TK A"], ["tk-b", "TK B"], ["sd-1", "SD kelas 1"],
    ["sd-2", "SD kelas 2"], ["sd-3", "SD kelas 3"],
  ] },
  { name: "category", label: "Jenis aktivitas", options: [
    ["custom", "Lainnya"], ["book", "Tugas buku"],
    ["drawing", "Menggambar / mewarnai"], ["writing", "Menulis"],
  ] },
  { name: "instruction", label: "Instruksi guru", max: AI_LIMITS.instruction, rows: 5, required: true },
  { name: "learningGoal", label: "Tujuan belajar (opsional)", max: AI_LIMITS.learningGoal, rows: 2 },
  { name: "assistanceLevel", label: "Tingkat bantuan", options: [
    ["step-by-step", "Bertahap"], ["concise", "Ringkas"],
  ] },
  { name: "materialsNotes", label: "Catatan perlengkapan / referensi (opsional)", max: AI_LIMITS.materialsNotes, rows: 2 },
];

const inputClass = "mt-2 block min-h-12 w-full rounded-xl border border-forest/30 bg-white px-4 py-3";
const buttonClass = "btn btn--primary disabled:cursor-not-allowed disabled:opacity-50";
const outlineClass = "btn btn--secondary disabled:opacity-50";

function snapshot(form, activity, revisionInstruction, textReviewed) {
  return JSON.stringify({ form, activity, revisionInstruction, textReviewed });
}

export default function AiActivityBuilderPage({ initialActivity = null, onSaved }) {
  const [form, setForm] = useState(() => initialActivity ? requestFromActivity(initialActivity) : { ...initialForm });
  const [activity, setActivity] = useState(() => initialActivity ? structuredClone(initialActivity) : null);
  const [savedId, setSavedId] = useState(initialActivity?.id ?? null);
  const [savedUpdatedAt, setSavedUpdatedAt] = useState(initialActivity?.updatedAt ?? null);
  const [revisionInstruction, setRevisionInstruction] = useState("");
  const [textReviewed, setTextReviewed] = useState(Boolean(initialActivity?.reviewedAt));
  const [saveContextConfirmation, setSaveContextConfirmation] = useState(false);
  const feedbackRef = useRef(null);
  const [imageStepId, setImageStepId] = useState(null);
  const [isImageQueue, setIsImageQueue] = useState(false);
  const [imageProgress, setImageProgress] = useState(null);
  const [pendingImages, setPendingImages] = useState([]);
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState("");
  const [statusAttempt, setStatusAttempt] = useState(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isPreparingImage, setIsPreparingImage] = useState(false);
  const busyRef = useRef(false);
  const sequenceRef = useRef(0);
  const activeRequestRef = useRef(null);
  const activityRef = useRef(activity);
  useLayoutEffect(() => { activityRef.current = activity; }, [activity]);
  const busy = isGenerating || isSaving || isPreparingImage || isImageQueue;
  const { blocker, markSaved } = useDraftGuard({
    snapshot: snapshot(form, activity, revisionInstruction, textReviewed), busy,
  });

  useEffect(() => {
    if (busy || feedback || saveContextConfirmation || blocker.state === "blocked") {
      feedbackRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [busy, feedback, saveContextConfirmation, blocker.state]);

  useEffect(() => setSaveContextConfirmation(false), [form, activity]);

  useEffect(() => {
    const controller = new AbortController();
    setStatusError("");
    textClient.getStatus({ signal: controller.signal })
      .then(setStatus)
      .catch((error) => {
        if (!controller.signal.aborted) setStatusError(error.message);
      });
    return () => controller.abort();
  }, [statusAttempt]);

  useEffect(() => () => {
    sequenceRef.current += 1;
    activeRequestRef.current?.abort();
  }, []);

  const isMock = status?.text.mode === "mock";
  const draftIsMock = activity?.generation?.textModel.startsWith("mock-");
  const inputChanged = activity && Object.entries(activity.aiInput).some(
    ([key, value]) => form[key].trim() !== value,
  );
  const batchTargets = planImageBatch(activity);
  const retryIds = imageProgress?.jobs.filter((job) => job.status === "error").map((job) => job.stepId) ?? [];
  const retryTargets = planImageBatch(activity, { stepIds: retryIds });

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
    setFeedback(null);
    setTextReviewed(false);
    if (name === "title") {
      setActivity((current) => current ? { ...current, title: value, reviewedAt: null } : current);
    }
  }

  function updateSteps(steps) {
    const ids = new Set(steps.filter((step) => step.visual.kind !== "icon").map((step) => step.visual.assetId));
    setPendingImages((current) => current.filter((image) => ids.has(image.id)));
    setActivity((current) => ({ ...current, steps, reviewedAt: null }));
    setTextReviewed(false);
    setFeedback(null);
  }

  function cancelGeneration() {
    sequenceRef.current += 1;
    activeRequestRef.current?.abort();
    activeRequestRef.current = null;
    busyRef.current = false;
    setIsGenerating(false);
    setIsImageQueue(false);
    setImageStepId(null);
    setImageProgress(cancelImageProgress);
    setFeedback({ type: "status", message: isImageQueue
      ? "Penungguan gambar dibatalkan. Provider mungkin tetap memproses dan menagih permintaan yang sudah dikirim."
      : "Permintaan dibatalkan. Draft sebelumnya tetap tersedia." });
  }

  async function generateDraft(revise = false) {
    if (busyRef.current) return;
    let request;

    try {
      request = parseTextRequest({
        ...form,
        ...(revise && activity ? { revision: revisionFromSteps(revisionInstruction, activity.steps) } : {}),
      });
    } catch (error) {
      setErrors(error.fieldErrors ?? {});
      setFeedback({ type: "error", message: error.message });
      return;
    }

    if (!status?.text.enabled) {
      setFeedback({ type: "error", message: status?.text.message ?? "Layanan AI belum tersedia. Isian tetap tersedia; coba lagi setelah layanan siap." });
      return;
    }
    if (activity && !window.confirm(
      "Ganti seluruh draft dengan hasil baru? Edit manual dan gambar pada draft akan diganti. Versi tersimpan tetap aman sampai Anda menyimpan lagi.",
    )) return;

    const sequence = ++sequenceRef.current;
    const controller = new AbortController();
    activeRequestRef.current = controller;
    busyRef.current = true;
    setIsGenerating(true);
    setErrors({});
    setFeedback(null);

    try {
      const result = await textClient.generateText(request, { signal: controller.signal });
      if (sequenceRef.current !== sequence) return;
      const next = createAiDraft({ request, result, previous: activity });
      setActivity(next);
      setForm(requestFromActivity(next));
      setPendingImages([]);
      setImageProgress(null);
      setRevisionInstruction("");
      setTextReviewed(false);
      setFeedback({
        type: "status",
        message: result.mode === "mock"
          ? "Contoh simulasi siap. Model asli belum mengolah instruksi atau revisi Anda."
          : "Draft siap. Periksa setiap kartu sebelum digunakan.",
      });
    } catch (error) {
      if (sequenceRef.current === sequence) {
        setFeedback({ type: "error", message: error.message });
      }
    } finally {
      if (sequenceRef.current === sequence) {
        activeRequestRef.current = null;
        busyRef.current = false;
        setIsGenerating(false);
      }
    }
  }

  async function handleUpload(stepId, file) {
    if (busyRef.current || !activity) return;
    const step = activity.steps.find((item) => item.id === stepId);
    if (!step) return;
    const draftId = activity.id;
    busyRef.current = true;
    setIsPreparingImage(true);
    setFeedback(null);

    try {
      const record = await prepareImage(file);
      setPendingImages((current) => [...current.filter((image) => image.id !== step.visual.assetId), record]);
      setActivity((current) => current?.id !== draftId ? current : {
        ...current,
        reviewedAt: null,
        steps: current.steps.map((item) => item.id !== stepId ? item : {
          ...item,
          visual: {
            kind: "uploaded", assetId: record.id, altText: "", mimeType: record.mimeType,
            width: record.width, height: record.height, needsReview: true,
          },
        }),
      });
      setTextReviewed(false);
    } catch (error) {
      setFeedback({ type: "error", message: error.message || "Gambar belum berhasil diproses." });
    } finally {
      busyRef.current = false;
      setIsPreparingImage(false);
    }
  }

  async function handleSave(allowOriginalContext = false) {
    if (busyRef.current || !activity) return;
    setSaveContextConfirmation(false);
    let draft;
    try {
      draft = reviewAiDraft({ activity, approved: textReviewed, title: form.title });
    } catch (error) {
      setFeedback({ type: "error", message: error.message });
      return;
    }
    if (activity.steps.some((step) => !step.visualBrief.trim())) {
      setFeedback({ type: "error", message: "Lengkapi deskripsi visual pada setiap kartu, termasuk kartu yang baru ditambahkan." });
      return;
    }
    if (inputChanged && allowOriginalContext !== true) {
      setSaveContextConfirmation(true);
      return;
    }

    if (!validateActivityV2(draft).valid) {
      setFeedback({ type: "error", message: "Periksa judul, instruksi, dan deskripsi visual pada kartu sebelum menyimpan." });
      return;
    }

    busyRef.current = true;
    setIsSaving(true);
    setFeedback(null);
    let saved;

    try {
      const result = await activityPersistence.saveActivity({ draft, savedId, expectedUpdatedAt: savedUpdatedAt, pendingImages });
      saved = result.activity;
      const nextForm = requestFromActivity(saved);
      markSaved(snapshot(nextForm, saved, "", true));
      setActivity(saved);
      setForm(nextForm);
      setSavedId(saved.id);
      setSavedUpdatedAt(saved.updatedAt);
      setPendingImages([]);
      setRevisionInstruction("");
      setTextReviewed(true);
      setFeedback({ type: "status", message: ["Aktivitas berhasil disimpan.", ...result.warnings].join(" ") });
    } catch (error) {
      setFeedback({ type: "error", message: [error.message || "Aktivitas belum berhasil disimpan.", ...(error.cleanupWarnings ?? [])].join(" ") });
    } finally {
      busyRef.current = false;
      setIsSaving(false);
    }
    if (saved) onSaved?.(saved);
  }

  async function handleGenerateImage(stepId) {
    if (busyRef.current || !activity || !status?.image?.enabled) return;
    const target = imageTarget(activity, stepId);
    const step = activity.steps.find((item) => item.id === stepId);
    if (!target || !step.visualBrief.trim()) return;
    await handleImageJobs([target]);
  }

  async function handleImageJobs(targets) {
    if (busyRef.current || !activity || !status?.image?.enabled || !targets.length) return;
    const sequence = ++sequenceRef.current;
    const controller = new AbortController();
    activeRequestRef.current = controller;
    busyRef.current = true;
    setIsImageQueue(true);
    setFeedback(null);
    try {
      const summary = await runImageQueue({
        targets,
        getActivity: () => activityRef.current,
        generate: (input, options) => imageClient.generateImage(input, options),
        prepare: prepareImage,
        signal: controller.signal,
        onProgress: (progress) => {
          if (sequenceRef.current !== sequence) return;
          setImageProgress(progress);
          setImageStepId(progress.jobs.find((job) => job.status === "loading")?.stepId ?? null);
        },
        commit: ({ target, record, result }) => {
          if (sequenceRef.current !== sequence || controller.signal.aborted) return false;
          const previous = activityRef.current?.steps.find((step) => step.id === target.stepId);
          const next = attachGeneratedImage(activityRef.current, target, record, result);
          if (!next) return false;
          activityRef.current = next;
          setActivity(next);
          setPendingImages((current) => [...current.filter((image) => image.id !== previous.visual.assetId), record]);
          setTextReviewed(false);
          return true;
        },
      });
      if (sequenceRef.current !== sequence) return;
      setFeedback({
        type: summary.failed ? "error" : "status",
        message: `${summary.succeeded} gambar siap, ${summary.failed} gagal, ${summary.canceled} dibatalkan, ${summary.stale} dilewati. Gambar yang berhasil tetap ada; periksa dan simpan jika sudah sesuai.`,
      });
    } catch (error) {
      if (sequenceRef.current === sequence) setFeedback({ type: "error", message: error.message });
    } finally {
      if (sequenceRef.current === sequence) {
        activeRequestRef.current = null;
        busyRef.current = false;
        setImageStepId(null);
        setIsImageQueue(false);
      }
    }
  }

  const saveIssues = activity ? [
    ...(!form.title.trim() ? ["Isi judul aktivitas."] : []),
    ...(activity.steps.some((step) => !step.instruction.trim()) ? ["Lengkapi instruksi utama pada seluruh kartu."] : []),
    ...(activity.steps.some((step) => !step.visualBrief.trim()) ? ["Lengkapi arahan ilustrasi pada seluruh kartu."] : []),
    ...(inputChanged ? ["Isian tugas berubah. Saat menyimpan, konfirmasikan penggunaan kartu saat ini atau buat ulang draft dari isian terbaru."] : []),
    ...(!textReviewed ? ["Periksa seluruh kartu dan gambar, lalu centang persetujuan akhir."] : []),
  ] : [];

  return (
    <section className="builder-page workspace-page">
      <p className="eyebrow">Ruang persiapan guru</p>
      <h1 className="page-title">{initialActivity ? "Edit aktivitas AI" : "Buat aktivitas dengan AI"}</h1>
      <p className="mt-4 max-w-2xl leading-relaxed text-ink/80">
        Tuliskan tugas untuk guru TK–SD kelas 3. Periksa hasilnya sebelum digunakan. Jangan sertakan informasi pribadi anak.
      </p>

      <ol className="builder-stages" aria-label="Tahap penyusunan aktivitas">
        <li className={!activity ? "is-current" : "is-complete"} aria-current={!activity ? "step" : undefined}><span><FileText size={18} aria-hidden="true" /></span><div><strong>Susun langkah</strong><p>Ceritakan tugas kelas</p></div></li>
        <li className={activity && !textReviewed ? "is-current" : ""} aria-current={activity && !textReviewed ? "step" : undefined}><span><Image size={18} aria-hidden="true" /></span><div><strong>Periksa kartu & gambar</strong><p>Edit atau revisi dengan AI</p></div></li>
        <li className={textReviewed ? "is-current" : ""} aria-current={textReviewed ? "step" : undefined}><span><Check size={18} aria-hidden="true" /></span><div><strong>Simpan aktivitas</strong><p>Siap digunakan di kelas</p></div></li>
      </ol>

      <div className={`service-status ${statusError ? "service-status--error" : ""}`} role="status">
        {statusError || status?.text.message || "Memeriksa ketersediaan layanan…"}
        {isMock && <p className="mt-2 font-semibold">SIMULASI — contoh tetap, bukan hasil AI asli.</p>}
        {!isMock && draftIsMock && <p className="mt-2 text-sm">Draft yang ditampilkan berasal dari simulasi. Permintaan baru mengikuti layanan yang aktif saat ini.</p>}
        {statusError && <button type="button" className={`${outlineClass} mt-3`} onClick={() => setStatusAttempt((value) => value + 1)}>Coba sambungkan lagi</button>}
      </div>

      <fieldset disabled={busy} aria-busy={busy} className="m-0 mt-8 min-w-0 border-0 p-0">
        <div className="builder-columns">
          <form noValidate className="context-form space-y-5" onSubmit={(event) => { event.preventDefault(); generateDraft(); }}>
            <div className="panel-heading"><span className="panel-number">01</span><div><h2>Konteks tugas</h2><p>Berikan arahan untuk menyusun kartu.</p></div></div>
            {fields.map((field) => {
              const id = `ai-${field.name}`;
              const props = {
                id, name: field.name, value: form[field.name], onChange: updateField,
                className: inputClass, "aria-invalid": Boolean(errors[field.name]),
                "aria-describedby": errors[field.name] ? `${id}-error` : undefined,
              };
              return (
                <div key={field.name} className={`form-field field-${field.name}`}>
                  <label htmlFor={id} className="font-semibold">{field.label}</label>
                  {field.options ? (
                    <select {...props}>{field.options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                  ) : field.rows ? (
                    <textarea {...props} rows={field.rows} maxLength={field.max} required={field.required} />
                  ) : (
                    <input {...props} type="text" maxLength={field.max} required={field.required} />
                  )}
                  {errors[field.name] && <p id={`${id}-error`} className="mt-2 text-sm text-red-800">{errors[field.name]}</p>}
                </div>
              );
            })}
            <p className="text-sm leading-relaxed text-ink/75">
              {isMock ? "Simulasi tidak mengirim data ke penyedia AI eksternal." : "Saat membuat atau merevisi draft, deskripsi kegiatan dikirim ke layanan AI eksternal."}
            </p>
            <button type="submit" className={buttonClass} disabled={!status?.text.enabled}>
              {activity ? "Buat ulang seluruh draft" : "Buat langkah dengan AI"}
            </button>
          </form>

          <section aria-labelledby="ai-preview-title" className="draft-panel min-w-0">
            <div className="panel-heading"><span className="panel-number">02</span><div><h2 id="ai-preview-title">Draft kartu</h2><p>{activity ? `${activity.steps.length} kartu untuk diperiksa` : "Hasil penyusunan akan tampil di sini"}</p></div></div>
            {!activity ? <div className="draft-empty"><div className="empty-card-stack" aria-hidden="true"><Layers size={42} strokeWidth={1.2} /></div><h3>Setiap tugas dimulai dari satu langkah.</h3><p>Isi konteks tugas, lalu pilih <strong>Buat langkah dengan AI</strong>. Periksa teks sebelum membuat ilustrasi.</p><span>Teks terlebih dahulu · Gambar saat diminta</span></div> : (
              <>
                <p className="mt-3 font-semibold wrap-anywhere">{activity.title}</p>
                {inputChanged && <p className="mt-3 text-sm">Isian tugas berubah. Buat ulang draft jika ingin menggunakan isian terbaru.</p>}
                {activity.teacherNotes.length > 0 && (
                  <aside className="mt-4 rounded-xl border border-forest/20 bg-white p-4">
                    <h3 className="font-semibold">Catatan untuk guru</h3>
                    <ul className="mt-2 list-disc space-y-2 pl-5 text-sm">{activity.teacherNotes.map((note, index) => <li key={index}>{note}</li>)}</ul>
                  </aside>
                )}
                <div className="image-approval mt-5 space-y-3 rounded-xl border border-forest/20 bg-white p-4">
                  <h3 className="font-semibold">Gambar kartu</h3>
                  <p className="text-sm">Generate gambar ilustrasi pakai AI, maksimal 6 sekali proses.</p>
                  {!status?.image?.enabled && <p className="text-sm" role="status">{status?.image?.message ?? "Memeriksa layanan gambar…"}</p>}
                  {status?.image?.mode === "mock" && <p className="text-sm font-semibold">SIMULASI — gambar contoh.</p>}
                  <div className="flex flex-wrap gap-3">
                    <button type="button" className={buttonClass} disabled={!status?.image?.enabled || !batchTargets.length} onClick={() => handleImageJobs(batchTargets)}>Buat gambar yang belum ada ({batchTargets.length})</button>
                    {retryTargets.length > 0 && <button type="button" className={outlineClass} disabled={!status?.image?.enabled} onClick={() => handleImageJobs(retryTargets)}>Coba ulang yang gagal ({retryTargets.length})</button>}
                  </div>
                </div>
                <StepListEditor steps={activity.steps} onChange={updateSteps} pendingImages={pendingImages} onUpload={handleUpload} showVisualBrief onGenerateImage={handleGenerateImage} canGenerateImages={Boolean(status?.image?.enabled)} />

                <div className="revision-panel mt-6 space-y-4 rounded-xl border border-forest/20 bg-white p-5">
                  <h3 className="font-semibold">Revisi dengan AI</h3>
                  <textarea id="ai-revision" value={revisionInstruction} onChange={(event) => setRevisionInstruction(event.target.value)} rows={3} maxLength={1500} className={inputClass} placeholder="Contoh: pecah langkah kedua menjadi tindakan yang lebih sederhana." />
                  <button type="button" className={outlineClass} disabled={!revisionInstruction.trim() || !status?.text.enabled} onClick={() => generateDraft(true)}>Revisi draft dengan AI</button>
                </div>

              </>
            )}
          </section>
        </div>
      </fieldset>
      <div className="builder-columns mt-6">
        <div className="builder-bottom-content" ref={feedbackRef}>
      {blocker.state === "blocked" && (
        <div role="alert" className="mt-5 rounded-xl border border-forest/30 bg-white p-5">
          <p className="font-semibold">{busy ? "Tunggu sampai proses selesai." : "Ada perubahan yang belum disimpan."}</p>
          <p className="mt-2 text-sm">{busy ? "Proses masih berlangsung. Anda dapat membatalkan permintaan teks terlebih dahulu." : "Meninggalkan halaman akan membuang perubahan draft."}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className={buttonClass} onClick={() => blocker.reset()}>Tetap di sini</button>
            <button type="button" className={outlineClass} disabled={busy} onClick={() => blocker.proceed()}>Tinggalkan draft</button>
          </div>
        </div>
      )}

      {busy && (
        <div className="mt-5 flex flex-wrap items-center gap-4" role="status">
          <p>{isImageQueue ? `Membuat gambar ${imageProgress?.completed ?? 0}/${imageProgress?.total ?? 0}…` : isGenerating ? "Menyiapkan draft…" : isSaving ? "Menyimpan aktivitas…" : "Memproses gambar…"}</p>
          {(isGenerating || isImageQueue) && <button type="button" className={outlineClass} onClick={cancelGeneration}>Batalkan permintaan</button>}
        </div>
      )}

      {feedback && <p role={feedback.type === "error" ? "alert" : "status"} className={`mt-5 rounded-xl p-4 ${feedback.type === "error" ? "bg-red-50 text-red-800" : "bg-white text-forest"}`}>{feedback.message}</p>}
      {imageProgress && (
        <section aria-label="Kemajuan gambar" className="mt-5 space-y-3 rounded-xl border border-forest/20 bg-white p-4">
          <p role="status" className="font-semibold">Gambar siap {imageProgress.succeeded}/{imageProgress.total} · Gagal {imageProgress.failed} · Dibatalkan {imageProgress.canceled}</p>
          <progress value={imageProgress.completed} max={imageProgress.total} aria-label="Kemajuan pembuatan gambar" className="w-full accent-forest" />
          <ul className="space-y-2 text-sm">
            {imageProgress.jobs.map((job) => <li key={job.stepId} className={job.status === "error" ? "text-red-800" : ""}>Kartu {job.number}: {job.message}</li>)}
          </ul>
          {imageStepId && <p className="text-sm">Satu kartu sedang diproses. Kartu berikutnya menunggu giliran.</p>}
        </section>
      )}


          {activity && (
            <>
              <section aria-label="Kesiapan penyimpanan" role="status" className="save-readiness mt-5">
                <h3 className="font-semibold">{saveIssues.length ? "Sebelum menyimpan" : "Siap disimpan"}</h3>
                {saveIssues.length ? <ul className="mt-2 list-disc space-y-2 pl-5 text-sm">{saveIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul> : <p className="mt-2 text-sm">Isi kartu dan persetujuan akhir sudah lengkap.</p>}
              </section>
              {saveContextConfirmation && (
                <div role="alert" className="mt-5 space-y-3 rounded-xl border border-forest/30 bg-white p-5">
                  <h3 className="font-semibold">Isian tugas berubah sejak draft dibuat</h3>
                  <p className="text-sm">Simpan kartu saat ini dengan konteks tugas sebelumnya, atau kembali ke formulir untuk membuat ulang draft dari isian terbaru.</p>
                  <div className="flex flex-wrap gap-3">
                    <button type="button" disabled={busy} className={buttonClass} onClick={() => handleSave(true)}>Simpan kartu saat ini</button>
                    <button type="button" className={outlineClass} onClick={() => setSaveContextConfirmation(false)}>Kembali periksa</button>
                  </div>
                </div>
              )}
                <fieldset disabled={busy} aria-labelledby="final-review-title" className="save-panel mt-6 space-y-4 border-t border-forest/20 pt-6">
                  <h3 id="final-review-title" className="font-semibold">Pemeriksaan akhir</h3>
                  <label className="flex items-start gap-3">
                    <input type="checkbox" checked={textReviewed} onChange={(event) => setTextReviewed(event.target.checked)} className="mt-1 size-5 shrink-0 accent-forest" />
                    <span>Saya sudah memeriksa isi dan urutan seluruh kartu, catatan guru, serta semua gambar. Semuanya sesuai dengan instruksi kegiatan.</span>
                  </label>
                  <button type="button" className={buttonClass} disabled={!textReviewed} onClick={() => handleSave()}>{savedId ? "Simpan Perubahan" : "Simpan Aktivitas"}</button>
                </fieldset>

            </>
          )}
        </div>
      </div>
    </section>
  );
}
