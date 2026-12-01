import { useState } from "react";
import { Link } from "react-router";
import { ArrowUpRight, ArrowRight, BookOpen, Pencil, ClipboardCheck, Monitor, Printer, Layers } from "lucide-react";
import ActivityCard from "../components/ActivityCard.jsx";

const lesson = [
  { id: "prepare", title: "Siapkan buku", instruction: "Siapkan buku Matematika dan pensilmu.", helpText: "Letakkan buku di atas meja.", icon: "book", visual: { kind: "icon" } },
  { id: "open", title: "Buka halaman 15", instruction: "Buka buku Matematika di halaman 15.", helpText: "Cari angka 15 di sudut halaman.", icon: "book-open", visual: { kind: "icon" } },
  { id: "work", title: "Kerjakan soal", instruction: "Kerjakan soal nomor 1 sampai 5.", helpText: "Mulai dari soal nomor 1. Kerjakan satu per satu.", icon: "pencil", visual: { kind: "icon" } },
  { id: "finish", title: "Kumpulkan tugas", instruction: "Kumpulkan tugas sesuai arahan guru.", helpText: "Periksa kembali jawabanmu sebelum dikumpulkan.", icon: "clipboard-check", visual: { kind: "icon" } },
];

export default function LandingPage() {
  const [selected, setSelected] = useState(0);

  return (
    <>
      <section className="landing-hero" aria-labelledby="hero-h">
        <div className="wrap"><div className="hero-grid">
          <div className="hero-copy">
            <p className="eyebrow">Untuk guru TK–SD kelas 3</p>
            <h1 id="hero-h">Kartu aktivitas untuk guru.</h1>
            <p className="hero__lead">Ubah tugas kelas menjadi langkah bergambar dengan AI. Guru memeriksa, murid mengikuti satu langkah setiap kali.</p>
          </div>
          <div className="lesson-collage" role="group" aria-label="Urutan kartu latihan Matematika">
            <p className="collage-heading"><BookOpen size={20} aria-hidden="true" /><span>Latihan Matematika</span><span className="meta">4 kartu</span></p>
            <div className="collage-cards">
              <div className="collage-main"><ActivityCard step={lesson[0]} number={1} headingAs="p" /></div>
              <div className="collage-next"><ActivityCard step={lesson[1]} number={2} headingAs="p" /></div>
              <div className="collage-last"><span className="step-small">3</span><Pencil size={23} aria-hidden="true" /><span>Kerjakan soal nomor 1–5.</span><ArrowRight size={18} aria-hidden="true" /></div>
            </div>
          </div>
          <div className="hero__cta">
            <Link to="/activities/new" className="btn btn--primary">Buat aktivitas <ArrowUpRight size={20} aria-hidden="true" /></Link>
            <Link to="/activities" className="link hero-secondary">Buka Aktivitas Saya</Link>
            <p className="hero-note">Teks, ilustrasi, presentasi,<br />dan kartu cetak dalam satu alur.</p>
          </div>
        </div></div>
      </section>

      <section id="alur" className="landing-workflow">
        <div className="wrap">
          <div className="section-heading">
            <h2 className="workflow-title">Instruksi menjadi langkah.</h2>
            <p>Tulis tugas, periksa teks dan gambar, lalu tampilkan atau cetak. Coba pilih kartu di bawah.</p>
          </div>
          <div className="app-frame" aria-label="Pratinjau kartu LangkahKecil">
            <div className="app-frame-bar"><span><BookOpen size={18} aria-hidden="true" /> Latihan Matematika</span><span>Pratinjau kartu</span></div>
            <div className="app-frame-body">
              <div className="lesson-list" role="group" aria-label="Pilih kartu pratinjau">
                {lesson.map((step, index) => <button key={step.id} type="button" aria-pressed={selected === index} onClick={() => setSelected(index)}><span>{String(index + 1).padStart(2, "0")}</span>{step.title}<ArrowUpRight size={16} aria-hidden="true" /></button>)}
                <p><ClipboardCheck size={18} aria-hidden="true" /> Guru memeriksa hasil AI sebelum kegiatan dimulai.</p>
              </div>
              <div className="lesson-preview"><ActivityCard key={lesson[selected].id} step={lesson[selected]} number={selected + 1} /></div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export function LandingFooter() {
  return (
      <footer className="landing-closing no-print">
        <div className="wrap">
          <div className="closing__cta"><p className="eyebrow">Persiapan pembelajaran inklusif · SDG 4</p><h2>Mulai dari tugas di kelas.</h2><Link to="/activities/new" className="btn btn--primary btn--xl">Buat aktivitas <ArrowUpRight aria-hidden="true" /></Link></div>
          <div className="closing-directory"><div className="closing-details">
            <div><Layers aria-hidden="true" size={24} /><h3>Sesuaikan kartu</h3><p>Edit langsung atau minta AI merevisi dengan arahan tambahan.</p></div>
            <div><Monitor aria-hidden="true" size={24} /><h3>Gunakan di kelas</h3><p>Tampilkan satu langkah atau semua kartu. Cetak untuk kegiatan tanpa layar.</p></div>
            <div><Printer aria-hidden="true" size={24} /><h3>Tersimpan di browser</h3><p>Tanpa akun. Data tidak tersinkron antarperangkat dan hilang jika data situs dihapus.</p></div>
          </div>
          <div className="landing-legal"><span className="brand-word">LangkahKecil</span><p>Teks oleh Gemini · Ilustrasi oleh FLUX.<br />Hindari informasi pribadi anak dalam instruksi.</p><Link to="/activities" className="link">Buka Aktivitas Saya</Link></div></div>
        </div>
      </footer>
  );
}
