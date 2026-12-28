import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { usePhone } from "@/hooks/use-phone";

/**
 * A group of cards behind one tap on a phone; from 640 px the cards alone, with nothing around them. The cards stay
 * mounted while it is closed (they read, and Copy for AI holds them), so a fold hides room, never a figure.
 */
export default function PhoneFold({ id, title, hint, forceOpen = false, className = "", bodyClassName = "space-y-3 pt-3", children }: {
  id: string; title: ReactNode; /** What is inside, in a few words. */ hint?: ReactNode; /** Open whatever was tapped (Customize needs every card's controls). */ forceOpen?: boolean; className?: string; bodyClassName?: string; children: ReactNode;
}) {
  const phone = usePhone();
  const [open, setOpen] = useState(false);
  if (!phone) return <>{children}</>;
  return (
    <details className={`group/fold border-0 ${className}`} data-phone-fold={id} data-testid={`phone-fold-${id}`} open={open || forceOpen} onToggle={(e) => { if (e.target === e.currentTarget && !forceOpen) setOpen(e.currentTarget.open); }}>
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 rounded-xl border border-border/60 bg-card/40 px-4 py-2 [&::-webkit-details-marker]:hidden" data-testid={`phone-fold-toggle-${id}`}>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold leading-snug text-foreground">{title}</span>
          {hint && <span className="block text-[12px] leading-snug text-muted-foreground">{hint}</span>}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open/fold:rotate-180" aria-hidden="true" />
      </summary>
      <div className={bodyClassName}>{children}</div>
    </details>
  );
}
