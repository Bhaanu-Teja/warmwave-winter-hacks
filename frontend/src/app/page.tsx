"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  CloudFog,
  Cpu,
  Flame,
  HeartHandshake,
  Home,
  Layers,
  Loader2,
  MapPin,
  PackagePlus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  ThermometerSnowflake,
  UploadCloud,
  Wind,
  X,
} from "lucide-react";

type EntityType = "NEED" | "DONATION" | "SHELTER";
type ItemStatus = "OPEN" | "MATCHED" | "DISPATCHED" | "COMPLETED";

interface CityRadar {
  city: string;
  temperature_c: number;
  humidity_pct: number;
  wind_kmh: number;
  fog_detected: boolean;
  risk_level: "SEVERE" | "HIGH" | "MODERATE" | "LOW";
  advisory: string;
  source: string;
}

interface ReliefItem {
  id: string;
  entity_type: EntityType;
  title: string;
  description: string;
  city: string;
  location: string;
  contact: string;
  quantity: number;
  status: ItemStatus;
  urgency?: string;
  category?: string;
  ai_summary?: string;
  triage_engine?: string;
  matched_shelter_name?: string;
  image_url?: string;
  created_at: string;
}

const DEFAULT_API_URL = process.env.NEXT_PUBLIC_API_URL || "";

const CITIES = ["New Delhi", "Lucknow", "Jaipur", "Chandigarh", "Patna", "Shimla"];

const RISK_STYLES: Record<string, string> = {
  SEVERE: "border-rose-500/40 bg-rose-500/10 text-rose-300",
  HIGH: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  MODERATE: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  LOW: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
};

const URGENCY_STYLES: Record<string, string> = {
  CRITICAL: "bg-rose-500/20 text-rose-300 border-rose-500/40",
  HIGH: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  MEDIUM: "bg-sky-500/20 text-sky-300 border-sky-500/40",
  LOW: "bg-slate-500/20 text-slate-300 border-slate-500/40",
  INFO: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
};

export default function WarmWaveDashboard() {
  const [apiUrl, setApiUrl] = useState<string>(DEFAULT_API_URL);
  const [radar, setRadar] = useState<CityRadar[]>([]);
  const [items, setItems] = useState<ReliefItem[]>([]);
  const [filterType, setFilterType] = useState<"ALL" | EntityType>("ALL");
  const [loading, setLoading] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [banner, setBanner] = useState<string>("");
  const [briefing, setBriefing] = useState<{ briefing: string; engine: string } | null>(null);
  const [briefingLoading, setBriefingLoading] = useState<boolean>(false);
  const [showArch, setShowArch] = useState<boolean>(false);
  const [demoMode, setDemoMode] = useState<boolean>(false);

  const [formType, setFormType] = useState<EntityType>("NEED");
  const [title, setTitle] = useState<string>("");
  const [description, setDescription] = useState<string>("");
  const [city, setCity] = useState<string>("New Delhi");
  const [location, setLocation] = useState<string>("");
  const [contact, setContact] = useState<string>("");
  const [quantity, setQuantity] = useState<number>(5);
  const [imageUrl, setImageUrl] = useState<string>("");

  const cleanBase = apiUrl.trim().replace(/\/+$/, "");

  const activateDemoMode = useCallback(async () => {
    setDemoMode(true);
    setLoading(true);
    setError("");
    try {
      const coords = [
        { city: "New Delhi", lat: 28.6139, lon: 77.209 },
        { city: "Lucknow", lat: 26.8467, lon: 80.9462 },
        { city: "Jaipur", lat: 26.9124, lon: 75.7873 },
        { city: "Chandigarh", lat: 30.7333, lon: 76.7794 },
        { city: "Patna", lat: 25.5941, lon: 85.1376 },
        { city: "Shimla", lat: 31.1048, lon: 77.1734 },
      ];
      const liveRadar: CityRadar[] = await Promise.all(
        coords.map(async (c) => {
          try {
            const r = await fetch(
              `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code`
            );
            const d = await r.json();
            const cur = d.current;
            const temp = Number(cur.temperature_2m);
            const code = Number(cur.weather_code);
            const fog = code === 45 || code === 48;
            const risk: CityRadar["risk_level"] =
              temp <= 4 || (temp <= 7 && fog)
                ? "SEVERE"
                : temp <= 10 || fog
                ? "HIGH"
                : temp <= 15
                ? "MODERATE"
                : "LOW";
            return {
              city: c.city,
              temperature_c: Math.round(temp * 10) / 10,
              humidity_pct: Number(cur.relative_humidity_2m),
              wind_kmh: Math.round(Number(cur.wind_speed_10m) * 10) / 10,
              fog_detected: fog,
              risk_level: risk,
              advisory:
                risk === "SEVERE"
                  ? "Severe cold-wave/fog alert. Prioritize night shelter beds and thermal blankets."
                  : risk === "HIGH"
                  ? "High winter chill risk. Increase evening blanket distribution."
                  : risk === "MODERATE"
                  ? "Cool night conditions expected. Pre-position coats at transit hubs."
                  : "Mild winter conditions. Focus on inventory restocking and shelter readiness.",
              source: "open-meteo-browser",
            };
          } catch {
            return {
              city: c.city,
              temperature_c: 8.5,
              humidity_pct: 72,
              wind_kmh: 9.0,
              fog_detected: false,
              risk_level: "HIGH",
              advisory: "High winter chill risk. Increase evening blanket distribution.",
              source: "demo-fallback",
            };
          }
        })
      );
      setRadar(liveRadar);
      if (items.length === 0) {
        setItems([
          {
            id: "sh-delhi-01",
            entity_type: "SHELTER",
            title: "Kashmere Gate Night Shelter (Rain Basera)",
            description: "24/7 heated winter shelter near ISBT with thermal mats and hot tea.",
            city: "New Delhi",
            location: "ISBT Kashmere Gate, Gate 3",
            contact: "+91-98100-11223",
            quantity: 45,
            status: "OPEN",
            urgency: "INFO",
            category: "SHELTER_BED",
            ai_summary: "Active winter shelter in New Delhi with 45 available beds.",
            created_at: new Date().toISOString(),
          },
          {
            id: "nd-delhi-01",
            entity_type: "NEED",
            title: "Urgent blankets needed for elderly group near AIIMS",
            description: "6 elderly citizens sleeping near the metro underpass in dense fog.",
            city: "New Delhi",
            location: "AIIMS Metro Gate 2 Underpass",
            contact: "Volunteer Arjun",
            quantity: 8,
            status: "OPEN",
            urgency: "CRITICAL",
            category: "BLANKETS",
            ai_summary: "CRITICAL priority (Blankets). Elderly individuals exposed to fog; dispatch nearest shelter volunteer.",
            matched_shelter_name: "Kashmere Gate Night Shelter (Rain Basera)",
            created_at: new Date().toISOString(),
          },
        ]);
      }
      setBanner("Interactive Browser Demo Mode active (live Open-Meteo weather + local state).");
    } finally {
      setLoading(false);
    }
  }, [items.length]);

  const loadData = useCallback(async () => {
    if (!cleanBase) return;
    setLoading(true);
    setError("");
    try {
      const [radarRes, itemsRes] = await Promise.all([
        fetch(`${cleanBase}/radar`),
        fetch(`${cleanBase}/items`),
      ]);
      if (!radarRes.ok || !itemsRes.ok) {
        throw new Error("Failed to fetch data from WarmWave API.");
      }
      const radarData = await radarRes.json();
      const itemsData = await itemsRes.json();
      setRadar(radarData.cities || []);
      setItems(itemsData.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to connect to backend API.");
    } finally {
      setLoading(false);
    }
  }, [cleanBase]);

  useEffect(() => {
    if (cleanBase) {
      loadData();
    }
  }, [cleanBase, loadData]);

  async function handleFileUpload(file: File | null) {
    if (!file || !cleanBase) return;
    setUploading(true);
    setError("");
    try {
      const res = await fetch(`${cleanBase}/upload-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content_type: file.type || "image/jpeg" }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || "Could not get S3 upload URL.");
      }
      const { upload_url, view_url } = await res.json();
      const putRes = await fetch(upload_url, {
        method: "PUT",
        headers: { "Content-Type": file.type || "image/jpeg" },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error("Direct S3 upload failed.");
      }
      setImageUrl(view_url);
      setBanner("Photo uploaded directly to Amazon S3 via pre-signed URL.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!cleanBase && !demoMode) {
      setError("Enter your AWS API Gateway URL or click Try Demo above.");
      return;
    }
    setSubmitting(true);
    setError("");
    setBanner("");
    if (demoMode && !cleanBase) {
      const text = `${title} ${description}`.toLowerCase();
      const urgency = text.includes("elderly") || text.includes("urgent") ? "CRITICAL" : "HIGH";
      const category = text.includes("coat") || text.includes("jacket") ? "WINTER_COATS" : "BLANKETS";
      const newItem: ReliefItem = {
        id: Math.random().toString(36).slice(2, 10),
        entity_type: formType,
        title,
        description,
        city,
        location: location || city,
        contact: contact || "Volunteer Desk",
        quantity: Number(quantity) || 1,
        status: "OPEN",
        urgency: formType === "SHELTER" ? "INFO" : urgency,
        category: formType === "SHELTER" ? "SHELTER_BED" : category,
        ai_summary: `Triaged ${formType.toLowerCase()} in ${city} as ${urgency} priority (${category}).`,
        created_at: new Date().toISOString(),
      };
      setItems((prev) => [newItem, ...prev]);
      setTitle("");
      setDescription("");
      setLocation("");
      setContact("");
      setBanner(`Saved in Demo Mode! AI Triage: ${newItem.urgency}.`);
      setSubmitting(false);
      return;
    }
    try {
      const res = await fetch(`${cleanBase}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity_type: formType,
          title,
          description,
          city,
          location,
          contact,
          quantity: Number(quantity) || 1,
          image_url: imageUrl,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || "Submission failed.");
      }
      const data = await res.json();
      setItems((prev) => [data.item, ...prev]);
      setTitle("");
      setDescription("");
      setLocation("");
      setContact("");
      setImageUrl("");
      setBanner(
        `Saved to DynamoDB! AI Triage: ${data.item.urgency || "INFO"} (${data.item.triage_engine || "ready"}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit item.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSeed() {
    if (!cleanBase) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${cleanBase}/seed`, { method: "POST" });
      if (!res.ok) throw new Error("Seed failed.");
      await loadData();
      setBanner("Loaded sample winter shelters, needs, and donations into DynamoDB.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to seed data.");
    } finally {
      setLoading(false);
    }
  }

  async function updateStatus(item: ReliefItem, status: ItemStatus) {
    if (demoMode && !cleanBase) {
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, status } : x)));
      return;
    }
    if (!cleanBase) return;
    try {
      const res = await fetch(`${cleanBase}/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity_type: item.entity_type, status }),
      });
      if (!res.ok) throw new Error("Status update failed.");
      const data = await res.json();
      setItems((prev) => prev.map((x) => (x.id === item.id ? data.item : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update status.");
    }
  }

  async function handleGenerateBriefing() {
    if (demoMode && !cleanBase) {
      const openNeedsCount = items.filter((i) => i.entity_type === "NEED" && i.status !== "COMPLETED").length;
      setBriefing({
        briefing: `1. Priority Dispatch: ${openNeedsCount} active winter need(s) queued for immediate shelter routing.\n2. Supply Routing: Match pledged blankets & winter coats to nearest Rain Basera.\n3. Radar Watch: Monitor Shimla and North India hubs for evening temperature drops.`,
        engine: "browser-demo-fallback",
      });
      return;
    }
    if (!cleanBase) return;
    setBriefingLoading(true);
    setError("");
    try {
      const res = await fetch(`${cleanBase}/briefing`, { method: "POST" });
      if (!res.ok) throw new Error("Failed to generate AI shift briefing.");
      const data = await res.json();
      setBriefing({ briefing: data.briefing, engine: data.engine });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Briefing failed.");
    } finally {
      setBriefingLoading(false);
    }
  }

  const filteredItems =
    filterType === "ALL" ? items : items.filter((i) => i.entity_type === filterType);

  const openNeeds = items.filter((i) => i.entity_type === "NEED" && i.status !== "COMPLETED").length;
  const activeDonations = items.filter((i) => i.entity_type === "DONATION").length;
  const openShelters = items.filter((i) => i.entity_type === "SHELTER").length;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-[#081226] to-slate-950 text-slate-100">
      <header className="border-b border-slate-800/80 bg-slate-950/70 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 shadow-lg shadow-sky-500/20">
              <ThermometerSnowflake className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">WarmWave</h1>
              <p className="text-xs text-slate-400">
                AI Cold-Wave Relief &amp; Shelter Coordinator • AWS Serverless
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="url"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder="Paste AWS API Gateway URL (https://...)"
              className="w-64 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none sm:w-80"
            />
            <button
              onClick={loadData}
              disabled={!cleanBase || loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-sky-500 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Sync
            </button>
            <button
              onClick={handleSeed}
              disabled={!cleanBase || loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              Seed Demo
            </button>
            <button
              onClick={activateDemoMode}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
            >
              Try Demo
            </button>
            <button
              onClick={() => setShowArch(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/20"
            >
              <Layers className="h-3.5 w-3.5" />
              AWS Architecture
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}
        {banner && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{banner}</span>
          </div>
        )}

        {/* Stats Row */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Active Winter Needs</span>
              <ShieldAlert className="h-4 w-4 text-rose-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{openNeeds}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Pledged Donations</span>
              <HeartHandshake className="h-4 w-4 text-sky-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{activeDonations}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Registered Shelters</span>
              <Home className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">{openShelters}</p>
          </div>
        </section>

        {/* AI Volunteer Shift Briefing */}
        <section className="rounded-2xl border border-indigo-500/30 bg-indigo-950/20 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5 text-indigo-400" />
              <div>
                <h2 className="text-sm font-semibold text-white">AI Volunteer Shift Briefing</h2>
                <p className="text-xs text-slate-400">
                  Synthesizes open needs, donations, and shelter capacity via Amazon Bedrock
                </p>
              </div>
            </div>
            <button
              onClick={handleGenerateBriefing}
              disabled={(!cleanBase && !demoMode) || briefingLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {briefingLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Cpu className="h-3.5 w-3.5" />
              )}
              Generate Briefing
            </button>
          </div>
          {briefing && (
            <div className="mt-3 rounded-xl border border-indigo-500/20 bg-slate-950/70 p-3 text-xs leading-relaxed text-indigo-100 whitespace-pre-line">
              {briefing.briefing}
              <div className="mt-2 text-[10px] uppercase tracking-wider text-indigo-400">
                Engine: {briefing.engine}
              </div>
            </div>
          )}
        </section>

        {/* Cold-Wave & Fog Radar */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <CloudFog className="h-5 w-5 text-sky-400" />
              Live Cold-Wave &amp; Fog Risk Radar
            </h2>
            <span className="text-xs text-slate-400">Powered by AWS Lambda + Open-Meteo</span>
          </div>

          {radar.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-6 text-center text-sm text-slate-400">
              {cleanBase
                ? "Click Sync to load live winter weather & cold-wave risk across Indian cities."
                : "Paste your AWS API Gateway URL above to load live Cold-Wave Radar."}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {radar.map((c) => (
                <div
                  key={c.city}
                  className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 transition hover:border-slate-700"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-sky-400" />
                      <h3 className="font-semibold text-white">{c.city}</h3>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        RISK_STYLES[c.risk_level] || RISK_STYLES.MODERATE
                      }`}
                    >
                      {c.risk_level}
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline gap-4 text-sm">
                    <span className="text-2xl font-bold text-white">{c.temperature_c}°C</span>
                    <span className="flex items-center gap-1 text-xs text-slate-400">
                      <Wind className="h-3.5 w-3.5" /> {c.wind_kmh} km/h
                    </span>
                    <span className="text-xs text-slate-400">RH {c.humidity_pct}%</span>
                    {c.fog_detected && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                        FOG
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">{c.advisory}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Main Grid: Form + Live Dispatch Feed */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Submission Form */}
          <div className="lg:col-span-5">
            <form
              onSubmit={handleSubmit}
              className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                  <PackagePlus className="h-5 w-5 text-sky-400" />
                  Submit Request / Donation
                </h2>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(["NEED", "DONATION", "SHELTER"] as EntityType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFormType(t)}
                    className={`rounded-lg py-2 text-xs font-semibold transition ${
                      formType === t
                        ? "bg-sky-600 text-white shadow"
                        : "border border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">Title *</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    formType === "NEED"
                      ? "e.g., 10 thermal blankets needed near Railway Station"
                      : formType === "DONATION"
                      ? "e.g., 12 winter jackets & woollen caps ready for pickup"
                      : "e.g., Community Night Shelter - Sector 14"
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">
                    {formType === "SHELTER" ? "Bed Capacity" : "Quantity"}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Landmark / Address</label>
                  <input
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g., Gate 2 Metro"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Contact / Volunteer</label>
                  <input
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="Name or phone"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  Details (used by AI Triage)
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe urgency, age group, or item condition..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  Optional Photo (Direct upload to Amazon S3)
                </label>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-slate-300 transition hover:border-sky-500">
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
                  ) : (
                    <UploadCloud className="h-4 w-4 text-sky-400" />
                  )}
                  <span>{imageUrl ? "Photo attached to S3" : "Choose image (JPG/PNG/WebP)"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting || (!cleanBase && !demoMode)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 py-2.5 text-sm font-semibold text-white shadow-lg shadow-sky-500/20 transition hover:from-sky-500 hover:to-indigo-500 disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Running AI Triage &amp; Saving...
                  </>
                ) : (
                  <>
                    <Flame className="h-4 w-4" />
                    Submit &amp; Run AI Triage
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Live Feed */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-white">Live Relief &amp; Dispatch Feed</h2>
              <div className="flex gap-1.5">
                {(["ALL", "NEED", "DONATION", "SHELTER"] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setFilterType(tab)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      filterType === tab
                        ? "bg-sky-600 text-white"
                        : "border border-slate-800 bg-slate-900 text-slate-400 hover:text-white"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-10 text-center text-sm text-slate-400">
                No items yet. Click <strong>Seed Demo</strong> above or submit a new request.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 transition hover:border-slate-700"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">
                            {item.entity_type}
                          </span>
                          {item.urgency && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                URGENCY_STYLES[item.urgency] || URGENCY_STYLES.MEDIUM
                              }`}
                            >
                              {item.urgency}
                            </span>
                          )}
                          {item.category && (
                            <span className="text-[11px] text-sky-400">{item.category}</span>
                          )}
                        </div>
                        <h3 className="mt-1.5 text-sm font-semibold text-white">{item.title}</h3>
                      </div>

                      <span className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-300">
                        {item.status}
                      </span>
                    </div>

                    {item.description && (
                      <p className="mt-2 text-xs text-slate-400">{item.description}</p>
                    )}

                    {item.ai_summary && (
                      <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-indigo-500/20 bg-indigo-500/10 p-2.5 text-xs text-indigo-200">
                        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-400" />
                        <span>{item.ai_summary}</span>
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-xs text-slate-400">
                      <div className="flex flex-wrap items-center gap-3">
                        <span>
                          <strong className="text-slate-200">{item.city}</strong> • {item.location}
                        </span>
                        <span>Qty: {item.quantity}</span>
                        {item.matched_shelter_name && (
                          <span className="text-emerald-400">
                            Matched: {item.matched_shelter_name}
                          </span>
                        )}
                      </div>

                      <div className="flex gap-1.5">
                        {item.status === "OPEN" && (
                          <button
                            onClick={() => updateStatus(item, "MATCHED")}
                            className="rounded bg-sky-600/20 px-2 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-600/30"
                          >
                            Match
                          </button>
                        )}
                        {(item.status === "OPEN" || item.status === "MATCHED") && (
                          <button
                            onClick={() => updateStatus(item, "DISPATCHED")}
                            className="rounded bg-amber-600/20 px-2 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-600/30"
                          >
                            Dispatch
                          </button>
                        )}
                        {item.status !== "COMPLETED" && (
                          <button
                            onClick={() => updateStatus(item, "COMPLETED")}
                            className="rounded bg-emerald-600/20 px-2 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-600/30"
                          >
                            Complete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      {showArch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Layers className="h-5 w-5 text-indigo-400" />
                <h3 className="text-base font-bold text-white">WarmWave AWS Serverless Architecture</h3>
              </div>
              <button
                onClick={() => setShowArch(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                <p className="font-semibold text-sky-400">AWS Amplify + Next.js</p>
                <p className="mt-1 text-slate-400">Static React/Tailwind dashboard hosted with zero server cost.</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                <p className="font-semibold text-sky-400">Amazon API Gateway + AWS Lambda</p>
                <p className="mt-1 text-slate-400">Python 3.13 serverless functions for Radar, Items CRUD, and S3 Upload URLs.</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                <p className="font-semibold text-emerald-400">Amazon DynamoDB</p>
                <p className="mt-1 text-slate-400">Pay-per-request NoSQL table with EntityTypeIndex GSI for fast queries.</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                <p className="font-semibold text-amber-400">Amazon S3 + Amazon Bedrock</p>
                <p className="mt-1 text-slate-400">Pre-signed S3 photo uploads and Nova Micro AI triage + shift briefings.</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
