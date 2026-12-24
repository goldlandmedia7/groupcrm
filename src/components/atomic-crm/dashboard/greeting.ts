export const TIME_ZONE = "Asia/Dubai";

/** "Good morning" / "Good afternoon" / "Good evening" for Dubai time. */
export const greetingFor = (date: Date): string => {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: TIME_ZONE,
    }).format(date),
  );
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
};
