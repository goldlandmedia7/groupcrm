import { cn } from "@/lib/utils";
import type { HTMLAttributes, ReactNode } from "react";

export interface TopToolbarProps extends HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
}

export const TopToolbar = (inProps: TopToolbarProps) => {
  const { className, children, ...props } = inProps;

  return (
    <div
      className={cn(
        // Wraps onto a second row on narrow screens instead of pushing
        // actions off the edge.
        "flex flex-auto flex-wrap justify-end items-end gap-2 whitespace-nowrap max-md:justify-start",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
};

export default TopToolbar;
