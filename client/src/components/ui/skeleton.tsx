import { cn } from "@/lib/utils"

function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    // data-ws-placeholder: on a Workspace board a card showing this keeps its whole place until its data arrives.
    <div
      data-ws-placeholder=""
      className={cn("animate-pulse rounded-md bg-muted", className)}
      {...props}
    />
  )
}

export { Skeleton }
