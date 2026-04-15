import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Layers } from "lucide-react";
import type { ParsedField, ParsedSection } from "@/lib/types";

interface FieldCardProps {
  field: ParsedField;
}

// Primitive type codes → canonical Java type name
const PRIMITIVE_TYPE_LABELS: Record<string, string> = {
  B: "byte",
  C: "char",
  D: "double",
  F: "float",
  I: "int",
  J: "long",
  S: "short",
  Z: "boolean",
};

function ChildSection({ section }: { section: ParsedSection }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs font-semibold text-foreground">{section.heading}</p>
      {section.fields.length === 0 ? (
        <p className="text-xs italic text-muted-foreground">No fields</p>
      ) : (
        <div className="flex flex-col gap-0.5">
          {section.fields.map((f, i) => (
            <div key={`${f.name}-${i}`} className="flex items-baseline gap-1.5">
              <span className="min-w-0 shrink-0 font-mono text-xs text-muted-foreground">
                {f.name}
              </span>
              <span className="min-w-0 truncate text-xs">
                {f.value ?? <em className="text-muted-foreground">null</em>}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function FieldCard({ field }: FieldCardProps) {
  // For primitive types, always use the canonical Java keyword.
  // For Object (L) and Array ([), prefer the class/element name stored in
  // field.type (extracted from className1 by the parser); fall back to
  // generic labels only if no specific name was found.
  let typeLabel: string | null;
  if (field.typeCode && PRIMITIVE_TYPE_LABELS[field.typeCode]) {
    typeLabel = PRIMITIVE_TYPE_LABELS[field.typeCode];
  } else if (field.typeCode === "L" || field.typeCode === "[") {
    typeLabel = field.type ?? (field.typeCode === "[" ? "Array" : "Object");
  } else {
    typeLabel = field.type ?? null;
  }

  const hasChildren = field.children && field.children.length > 0;

  const card = (
    <Card
      className={`flex flex-col gap-0 overflow-hidden${hasChildren ? " cursor-default" : ""}`}
    >
      <CardHeader className="pb-2 pt-3 px-3">
        <div className="flex items-start justify-between gap-1">
          <CardTitle className="break-all text-sm font-semibold">
            {field.name}
          </CardTitle>
          {hasChildren && (
            <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          )}
        </div>
        {typeLabel && (
          <Badge variant="secondary" className="text-xs">
            {typeLabel}
          </Badge>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-1 px-3 pb-3">
        {field.value !== null ? (
          <p className="break-all text-sm">{field.value}</p>
        ) : (
          <p className="text-xs italic text-muted-foreground">no value</p>
        )}
        {field.hex && (
          <p className="break-all font-mono text-xs text-muted-foreground">
            {field.hex}
          </p>
        )}
      </CardContent>
    </Card>
  );

  if (!hasChildren) return card;

  return (
    <HoverCard openDelay={200} closeDelay={100}>
      <HoverCardTrigger asChild>{card}</HoverCardTrigger>
      <HoverCardContent
        side="top"
        align="start"
        className="w-80 max-h-72 overflow-y-auto p-3"
      >
        <div className="flex flex-col gap-3">
          {(field.children as ParsedSection[]).map((section) => (
            <ChildSection key={section.id} section={section} />
          ))}
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
