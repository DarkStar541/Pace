import { useState } from "react";
import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export function HelpHint({ label, children }: { label: string; children: string }) {
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const name = `Help for ${label}`;

  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip open={tooltipOpen && !popoverOpen} onOpenChange={setTooltipOpen}>
        <Popover
          open={popoverOpen}
          onOpenChange={(open) => {
            setTooltipOpen(false);
            setPopoverOpen(open);
          }}
        >
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={name}
                className="inline-grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <Info aria-hidden="true" className="size-3.5" />
              </button>
            </PopoverTrigger>
          </TooltipTrigger>
          <PopoverContent
            aria-label={name}
            onOpenAutoFocus={(event) => event.preventDefault()}
            className="max-w-[calc(100vw-1rem)] px-3 py-2 text-sm leading-snug"
          >
            {children}
          </PopoverContent>
        </Popover>
        <TooltipContent className="max-w-64 border border-border bg-popover leading-snug text-popover-foreground shadow-md">
          {children}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
