"use client";

import { AlertTriangle, Building2, Clock, FlaskConical, PackagePlus, Trophy } from "lucide-react";
import type { Resource, ResourceCategory } from "@/lib/types";

interface ResourceSidebarProps {
  resources: Resource[];
  selectedResourceId: string | null;
  categoryFilter: ResourceCategory | "all";
  onCategoryChange: (cat: ResourceCategory | "all") => void;
  onSelect: (resourceId: string) => void;
}

const CATEGORIES: Array<{ id: ResourceCategory | "all"; label: string }> = [
  { id: "all", label: "All" },
  { id: "sports", label: "Sports" },
  { id: "room", label: "Rooms" },
  { id: "lab_equipment", label: "Lab Gear" },
];

function CategoryIcon({ category }: { category: ResourceCategory }) {
  if (category === "sports") return <Trophy className="w-4 h-4 text-emerald-700 shrink-0" />;
  if (category === "room") return <Building2 className="w-4 h-4 text-blue-700 shrink-0" />;
  return <FlaskConical className="w-4 h-4 text-violet-700 shrink-0" />;
}

export function ResourceSidebar({
  resources,
  selectedResourceId,
  categoryFilter,
  onCategoryChange,
  onSelect,
}: ResourceSidebarProps) {
  const filtered =
    categoryFilter === "all"
      ? resources
      : resources.filter((r) => r.category === categoryFilter);

  return (
    <aside className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-sm">
      <div className="flex items-center justify-between mb-3 px-1">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Campus Facilities
        </h2>
        <span className="text-[11px] font-medium text-slate-400">{filtered.length} listed</span>
      </div>

      <div className="grid grid-cols-4 gap-1 bg-slate-100 p-1 rounded-xl mb-3">
        {CATEGORIES.map((cat) => {
          const active = categoryFilter === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onCategoryChange(cat.id)}
              className={`text-xs font-medium py-1.5 rounded-lg transition cursor-pointer ${
                active
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-0.5">
        {filtered.map((res) => {
          const selected = res.id === selectedResourceId;
          return (
            <button
              key={res.id}
              type="button"
              onClick={() => onSelect(res.id)}
              className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                selected
                  ? "border-teal-600 bg-teal-50/70 ring-1 ring-teal-600/20"
                  : "border-transparent hover:border-slate-200 hover:bg-slate-50"
              }`}
            >
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5">
                  <CategoryIcon category={res.category} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-semibold text-slate-900 truncate">{res.name}</p>
                  </div>
                  <p className="text-xs text-slate-500 truncate mt-0.5">{res.locationLabel}</p>

                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    {!res.isOperational ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-200">
                        <AlertTriangle className="w-3 h-3" />
                        Under Renovation
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        {res.capacityLabel}
                      </span>
                    )}

                    {res.bufferMinutes > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        <Clock className="w-2.5 h-2.5" />+{res.bufferMinutes}m reset
                      </span>
                    )}

                    {res.isAddOn && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700">
                        <PackagePlus className="w-2.5 h-2.5" />
                        Add-on
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
