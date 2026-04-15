import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { FieldCard } from "./FieldCard";
import type { ParsedSection } from "@/lib/types";

interface StreamSectionProps {
  section: ParsedSection;
  index: number;
}

const BADGE_COLORS: Record<string, string> = {
  TC_OBJECT: "bg-blue-100 text-blue-800 border-blue-200",
  TC_CLASSDESC: "bg-purple-100 text-purple-800 border-purple-200",
  TC_STRING: "bg-emerald-100 text-emerald-800 border-emerald-200",
  TC_ARRAY: "bg-orange-100 text-orange-800 border-orange-200",
  TC_REFERENCE: "bg-yellow-100 text-yellow-800 border-yellow-200",
  TC_NULL: "bg-slate-100 text-slate-600 border-slate-200",
  TC_ENUM: "bg-pink-100 text-pink-800 border-pink-200",
};

export function StreamSection({ section, index }: StreamSectionProps) {
  const badgeColor =
    section.badge && BADGE_COLORS[section.badge]
      ? BADGE_COLORS[section.badge]
      : "bg-slate-100 text-slate-700 border-slate-200";

  return (
    <div className="flex flex-col gap-3">
      {index > 0 && <Separator />}
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="break-all text-lg font-semibold leading-tight">
              {section.heading}
            </h2>
            {section.badge && (
              <Badge
                variant="outline"
                className={`shrink-0 font-mono text-xs ${badgeColor}`}
              >
                {section.badge}
              </Badge>
            )}
          </div>
          {section.subheading && (
            <p className="font-mono text-xs text-muted-foreground">
              serialVersionUID: {section.subheading}
            </p>
          )}
        </div>
      </div>

      {section.fields.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {section.fields.map((field, i) => (
            <FieldCard key={`${field.name}-${i}`} field={field} />
          ))}
        </div>
      ) : (
        <p className="text-sm italic text-muted-foreground">No fields</p>
      )}
    </div>
  );
}
