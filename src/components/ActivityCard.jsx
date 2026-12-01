import {
  Book,
  BookOpen,
  CircleCheck,
  ClipboardCheck,
  Eye,
  FileText,
  Image as ImageIcon,
  ListChecks,
  Palette,
  Pencil,
  Scissors,
} from "lucide-react";
import { useId, useState } from "react";
import VisualMedia from "./VisualMedia.jsx";

const icons = {
  book: Book,
  "book-open": BookOpen,
  pencil: Pencil,
  palette: Palette,
  eye: Eye,
  scissors: Scissors,
  "check-circle": CircleCheck,
  "clipboard-check": ClipboardCheck,
  "file-text": FileText,
  image: ImageIcon,
  "list-checks": ListChecks,
};

export default function ActivityCard({
  step,
  number,
  large = false,
  collapsibleHelp = false,
  pendingImage,
  onVisualStatus,
  headingAs,
}) {
  const Icon = icons[step.icon] ?? BookOpen;
  const [helpOpen, setHelpOpen] = useState(false);
  const helpId = useId();
  const Heading = headingAs ?? (large ? "h2" : "h3");

  return (
    <article
      className={`activity-card ${large ? "activity-card--large" : ""} h-full rounded-2xl border border-forest/20 bg-white ${
        large ? "p-6 sm:p-10" : "p-6"
      }`}
    >
      <div className="card-heading flex items-center gap-3">
        <span className="card-number flex size-10 shrink-0 items-center justify-center rounded-full bg-sunshine font-bold">
          {number}
        </span>
        {step.title && (
          <Heading
            className={`font-bold wrap-anywhere ${
              large ? "text-2xl sm:text-3xl" : "text-lg"
            }`}
          >
            {step.title}
          </Heading>
        )}
      </div>

      <VisualMedia
        visual={step.visual}
        pendingImage={pendingImage}
        large={large}
        onStatus={onVisualStatus}
        fallback={
          <Icon
            aria-hidden="true"
            size={large ? 88 : 52}
            strokeWidth={1.7}
            className="my-6 text-forest"
          />
        }
      />

      <p
        className={`leading-relaxed wrap-anywhere ${
          large ? "text-2xl sm:text-4xl" : "text-xl"
        }`}
      >
        {step.instruction}
      </p>

      {step.helpText.trim() && (
        <div className="mt-6 border-t border-forest/15 pt-4">
          {collapsibleHelp && (
            <button
              type="button"
              onClick={() => setHelpOpen((current) => !current)}
              aria-expanded={helpOpen}
              aria-controls={helpId}
              className="min-h-11 rounded-lg border border-forest/30 px-4 py-2 font-semibold text-forest"
            >
              {helpOpen ? "Tutup Bantuan" : "Butuh Bantuan?"}
            </button>
          )}

          <p
            id={helpId}
            hidden={collapsibleHelp && !helpOpen}
            className={`leading-relaxed wrap-anywhere ${
              collapsibleHelp ? "mt-4" : ""
            } ${large ? "text-lg" : "text-sm"}`}
          >
            <span className="font-semibold">Bantuan: </span>
            {step.helpText}
          </p>
        </div>
      )}
    </article>
  );
}
