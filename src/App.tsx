import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { describePipeline, nextGeneration, seedPopulation } from "./evolution";
import { applyPipeline, imageBitmapToData, loadImageFile } from "./render";
import type { Pipeline, Population } from "./types";

const DEFAULT_POP_SIZE = 9;
const MIN_POP_SIZE = 4;
const MAX_POP_SIZE = 16;

type PreviewMap = Record<string, string>;

export default function App() {
  const [source, setSource] = useState<ImageData | null>(null);
  const [sourcePreview, setSourcePreview] = useState<string | null>(null);
  const [population, setPopulation] = useState<Population | null>(null);
  const [popSize, setPopSize] = useState(DEFAULT_POP_SIZE);
  const [previews, setPreviews] = useState<PreviewMap>({});
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewUrlsRef = useRef<PreviewMap>({});

  useEffect(() => {
    previewUrlsRef.current = previews;
  }, [previews]);

  useEffect(() => {
    return () => {
      for (const url of Object.values(previewUrlsRef.current)) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  const handleUpload = useCallback(async (file: File) => {
    setError(null);
    try {
      const bitmap = await loadImageFile(file);
      const data = imageBitmapToData(bitmap);
      setSource(data);
      if (sourcePreview) URL.revokeObjectURL(sourcePreview);
      setSourcePreview(URL.createObjectURL(file));
      setPopulation(null);
      for (const url of Object.values(previewUrlsRef.current)) URL.revokeObjectURL(url);
      setPreviews({});
    } catch (e) {
      setError(`Upload fehlgeschlagen: ${(e as Error).message}`);
    }
  }, [sourcePreview]);

  const renderPopulation = useCallback(async (pop: Population, src: ImageData) => {
    setRendering(true);
    const next: PreviewMap = {};
    try {
      for (const p of pop.pipelines) {
        const blob = await applyPipeline(src, p);
        next[p.id] = URL.createObjectURL(blob);
      }
      for (const [id, url] of Object.entries(previewUrlsRef.current)) {
        if (!next[id]) URL.revokeObjectURL(url);
      }
      setPreviews(next);
    } catch (e) {
      setError(`Rendering fehlgeschlagen: ${(e as Error).message}`);
    } finally {
      setRendering(false);
    }
  }, []);

  const seed = useCallback(() => {
    if (!source) return;
    const pop = seedPopulation(popSize);
    setPopulation(pop);
    void renderPopulation(pop, source);
  }, [source, popSize, renderPopulation]);

  const evolve = useCallback(() => {
    if (!source || !population) return;
    const nextPop = nextGeneration(population, popSize);
    setPopulation(nextPop);
    void renderPopulation(nextPop, source);
  }, [source, population, popSize, renderPopulation]);

  const togglePick = useCallback((id: string) => {
    setPopulation((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        pipelines: prev.pipelines.map((p) =>
          p.id === id ? { ...p, picks: p.picks > 0 ? 0 : 1 } : p,
        ),
      };
    });
  }, []);

  const reset = useCallback(() => {
    setPopulation(null);
    for (const url of Object.values(previewUrlsRef.current)) URL.revokeObjectURL(url);
    setPreviews({});
  }, []);

  const likedCount = useMemo(
    () => population?.pipelines.filter((p) => p.picks > 0).length ?? 0,
    [population],
  );

  return (
    <div className="min-h-full flex flex-col">
      <header className="border-b border-neutral-800 px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Neuraxon Image Evolution</h1>
          <p className="text-xs text-neutral-400">
            Filter-Neuronen evolvieren — like was gefällt, evolve, wiederholen.
          </p>
        </div>
        <div className="flex items-center gap-3 text-sm text-neutral-300">
          <span>Gen {population?.generation ?? 0}</span>
          <button
            onClick={reset}
            disabled={!population}
            className="px-3 py-1.5 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Reset
          </button>
        </div>
      </header>

      <main className="flex-1 px-6 py-6 flex flex-col lg:flex-row gap-6">
        <aside className="lg:w-72 flex-shrink-0 space-y-6">
          <section>
            <h2 className="text-sm uppercase tracking-wider text-neutral-400 mb-2">
              Quellbild
            </h2>
            <label className="block cursor-pointer">
              <div
                className={clsx(
                  "border-2 border-dashed rounded-lg aspect-square flex items-center justify-center overflow-hidden",
                  sourcePreview
                    ? "border-neutral-700"
                    : "border-neutral-700 hover:border-neutral-500 bg-neutral-900",
                )}
              >
                {sourcePreview ? (
                  <img
                    src={sourcePreview}
                    alt="source"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-sm text-neutral-400 text-center px-4">
                    Klicken oder Bild hierher ziehen
                  </span>
                )}
              </div>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUpload(f);
                }}
              />
            </label>
          </section>

          <section>
            <label className="block text-sm mb-1">
              Population: <span className="text-neutral-400">{popSize}</span>
            </label>
            <input
              type="range"
              min={MIN_POP_SIZE}
              max={MAX_POP_SIZE}
              value={popSize}
              onChange={(e) => setPopSize(parseInt(e.target.value, 10))}
              className="w-full"
            />
          </section>

          <section className="space-y-2">
            <button
              onClick={seed}
              disabled={!source || rendering}
              className="w-full px-4 py-2 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {population ? "Neu Seed" : "Seed Population"}
            </button>
            <button
              onClick={evolve}
              disabled={!population || likedCount === 0 || rendering}
              className="w-full px-4 py-2 rounded bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Evolve → ({likedCount} geliked)
            </button>
          </section>

          {error && (
            <div className="text-sm text-red-400 border border-red-800 bg-red-950/40 rounded p-2">
              {error}
            </div>
          )}

          {rendering && (
            <div className="text-sm text-neutral-400">Rendering…</div>
          )}
        </aside>

        <section className="flex-1">
          {!population && (
            <div className="h-full flex items-center justify-center text-neutral-500 border border-neutral-800 rounded-lg">
              Lade ein Bild hoch und klicke „Seed Population".
            </div>
          )}
          {population && (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {population.pipelines.map((p) => (
                <PipelineCard
                  key={p.id}
                  pipeline={p}
                  previewUrl={previews[p.id]}
                  onToggle={() => togglePick(p.id)}
                />
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function PipelineCard({
  pipeline,
  previewUrl,
  onToggle,
}: {
  pipeline: Pipeline;
  previewUrl: string | undefined;
  onToggle: () => void;
}) {
  const liked = pipeline.picks > 0;
  return (
    <div
      className={clsx(
        "rounded-lg border bg-neutral-900 overflow-hidden flex flex-col",
        liked ? "border-fuchsia-500" : "border-neutral-800",
      )}
    >
      <button
        onClick={onToggle}
        className="relative aspect-square bg-neutral-950 overflow-hidden group"
      >
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="variant"
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-neutral-600 text-xs">
            rendering…
          </div>
        )}
        <span
          className={clsx(
            "absolute top-2 right-2 text-xl select-none transition-opacity",
            liked ? "opacity-100" : "opacity-40 group-hover:opacity-80",
          )}
          aria-hidden
        >
          {liked ? "♥" : "♡"}
        </span>
      </button>
      <div className="px-3 py-2 text-[11px] text-neutral-400 break-words font-mono leading-snug">
        {describePipeline(pipeline) || "(leer)"}
      </div>
    </div>
  );
}
