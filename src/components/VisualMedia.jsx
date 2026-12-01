import { useEffect, useState } from "react";
import { mediaRepository } from "../features/media/mediaRepository.js";

function ImageVisual({
  visual,
  pendingImage,
  fallback,
  large,
  onStatus,
}) {
  const [result, setResult] = useState({
    status: "loading",
    url: null,
  });

  useEffect(() => {
    let active = true;
    let objectUrl = null;

    setResult({ status: "loading", url: null });

    async function loadImage() {
      try {
        const record = pendingImage?.id === visual.assetId
          ? pendingImage
          : await mediaRepository.getImage(visual.assetId);

        if (!active) return;

        if (
          !record ||
          record.mimeType !== visual.mimeType ||
          record.width !== visual.width ||
          record.height !== visual.height
        ) {
          throw new Error("Gambar tidak tersedia.");
        }

        objectUrl = URL.createObjectURL(record.blob);

        // URL tersedia, tetapi gambar belum tentu selesai dimuat.
        setResult({
          status: "source",
          url: objectUrl,
        });
      } catch {
        if (active) {
          setResult({ status: "error", url: null });
        }
      }
    }

    loadImage();

    return () => {
      active = false;

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [
    visual.assetId,
    visual.mimeType,
    visual.width,
    visual.height,
    pendingImage,
  ]);

  useEffect(() => {
    onStatus?.(
      visual.assetId,
      result.status === "source" ? "loading" : result.status,
    );
  }, [visual.assetId, result.status, onStatus]);

  if (
    result.status === "loading" ||
    result.status === "error"
  ) {
    return (
      <div aria-busy={result.status === "loading"}>
        {fallback}

        <p className="mb-4 text-sm text-forest" role="status">
          {result.status === "loading"
            ? "Memuat gambar…"
            : "Gambar tidak tersedia. Ikon digunakan sementara."}
        </p>
      </div>
    );
  }

  return (
    <img
      src={result.url}
      alt={visual.altText}
      width={visual.width}
      height={visual.height}
      loading="eager"
      onLoad={() => {
        setResult((current) =>
          current.status === "source"
            ? { ...current, status: "ready" }
            : current,
        );
      }}
      onError={() => {
        setResult({ status: "error", url: null });
      }}
      className={`my-6 block w-full rounded-xl object-contain ${
        large ? "max-h-80" : "max-h-56"
      }`}
    />
  );
}

export default function VisualMedia({
  visual,
  pendingImage,
  fallback,
  large = false,
  onStatus,
}) {
  if (!visual || visual.kind === "icon") {
    return fallback;
  }

  return (
    <ImageVisual
      key={visual.assetId}
      visual={visual}
      pendingImage={pendingImage}
      fallback={fallback}
      large={large}
      onStatus={onStatus}
    />
  );
}
