/** Unread chat messages, read aloud as "3 unread messages". */
export const UnreadBadge = ({
  count,
  className = "",
}: {
  count: number;
  className?: string;
}) => (
  <span
    className={`min-w-4 rounded-full bg-primary px-1 text-center text-[0.65rem] font-semibold leading-4 text-primary-foreground ${className}`}
  >
    {count > 99 ? "99+" : count}
    <span className="sr-only">
      {count === 1 ? " unread message" : " unread messages"}
    </span>
  </span>
);
