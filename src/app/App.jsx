import { BookOpen } from "lucide-react";
import {
  Link,
  NavLink,
  Route,
  Routes,
  useNavigate,
  useMatch,
  useLocation,
} from "react-router";
import { useEffect, useRef } from "react";

import AiActivityBuilderPage from "../pages/AiActivityBuilderPage.jsx";
import ActivitiesPage from "../pages/ActivitiesPage.jsx";
import ActivityDetailPage from "../pages/ActivityDetailPage.jsx";
import ActivityEditPage from "../pages/ActivityEditPage.jsx";
import PrintPage from "../pages/PrintPage.jsx";
import PresentationPage from "../pages/PresentationPage.jsx";
import LandingPage, { LandingFooter } from "../pages/Landing.jsx";


function PageHeading({ title, children }) {
  return (
    <section className="py-12 sm:py-20">
      <h1 className="max-w-3xl text-3xl leading-tight font-bold sm:text-5xl">
        {title}
      </h1>
      {children}
    </section>
  );
}

export default function App() {

  const navigate = useNavigate();
  const isPrintPage = Boolean(useMatch("/activities/:id/print"));
  const isPresentationPage = Boolean(useMatch("/activities/:id/present"));

  const { pathname, search } = useLocation();
  const pageLocation = `${pathname}${search}`;
  const mainRef = useRef(null);
  const previousPath = useRef(pageLocation);

  useEffect(() => {
    const heading = mainRef.current?.querySelector("h1");
    document.title = heading
      ? `${heading.textContent} | LangkahKecil`
      : "LangkahKecil";

    if (previousPath.current !== pageLocation) {
      mainRef.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
      previousPath.current = pageLocation;
    }
  }, [pageLocation]);

  return (
    <div className={`app-shell flex min-h-dvh flex-col ${isPresentationPage ? "presentation-shell" : "teacher-shell"} ${pathname === "/" ? "landing-shell" : ""} ${ isPrintPage ? "print-layout" : "" }`}>
      <a
        href="#main"
        className="skip-link no-print sr-only focus:not-sr-only focus:absolute focus:z-30 focus:bg-white focus:p-4"
      >
        Lewati ke konten utama
      </a>


      {!isPresentationPage && (
        <header className="site-header nav no-print">
          <nav
            aria-label="Navigasi utama"
            className="site-nav wrap"
          >
            <Link
              to="/"
              className="brand"
            >
              <span className="brand-symbol"><BookOpen aria-hidden="true" size={23} strokeWidth={1.7} /></span>
              <span>LangkahKecil</span>
            </Link>

            <div className="nav-actions">
              {[
                ["/activities", "Aktivitas Saya"],
                ["/activities/new", "Buat aktivitas"],
              ].map(([to, label]) => (
                <NavLink
                  key={to}
                  to={to}
                  end
                  className={({ isActive }) =>
                    `${to === "/activities/new" ? "btn btn--primary" : "nav-link"} ${isActive ? "is-active" : ""}`
                  }
                >
                  {to === "/activities" ? <><span className="hidden sm:inline">{label}</span><span className="sm:hidden">Aktivitas</span></> : label}
                </NavLink>
              ))}
            </div>
          </nav>
        </header>
      )}

      <main
        id="main"
        ref={mainRef}
        tabIndex={-1}
        className={`main-content min-w-0 flex-1 ${isPresentationPage ? "presentation-main" : ""}`}
      >
        <Routes>

          <Route path="/" element={<LandingPage />} />

          <Route path="/activities" element={<ActivitiesPage />} />
                    
          <Route
            path="/activities/new"
            element={
              <AiActivityBuilderPage
                key="new"
                onSaved={(saved) =>
                  navigate(
                    `/activities/${encodeURIComponent(saved.id)}`,
                    { replace: true, state: { saved: true } },
                  )
                }
              />
            }
          />

          <Route
            path="/activities/:id"
            element={<ActivityDetailPage />}
          />

          <Route
            path="/activities/:id/edit"
            element={<ActivityEditPage />}
          />

          <Route
            path="*"
            element={
              <PageHeading title="Halaman tidak ditemukan">
                <Link
                  to="/"
                  className="mt-6 inline-flex min-h-11 items-center text-forest underline"
                >
                  Kembali ke beranda
                </Link>
              </PageHeading>
            }
          />

          <Route
            path="/activities/:id/print"
            element={<PrintPage />}
          />

          <Route
            path="/activities/:id/present"
            element={<PresentationPage />}
          />

        </Routes>
      </main>

      {pathname === "/" && <LandingFooter />}

      {!isPresentationPage && pathname !== "/" && (
        <footer className="site-footer no-print">
          <div className="wrap footer-row"><span>LangkahKecil</span><p>Disiapkan guru. Disesuaikan untuk murid.</p><Link to="/activities">Aktivitas Saya</Link></div>
        </footer>
      )}
    </div>
  );
}
