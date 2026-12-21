/**
 * Turns technical error text (database, network, Edge Function plumbing)
 * into plain words a non-technical person can act on. Text that is already
 * written for people (no known technical pattern) is returned unchanged.
 */

interface Rule {
  pattern: RegExp;
  message: string;
}

const RULES: Rule[] = [
  {
    pattern:
      /failed to fetch|networkerror|network request failed|load failed|could not be reached|err_internet_disconnected/i,
    message:
      "We couldn't connect to the server. Check your internet connection and try again.",
  },
  {
    pattern: /timed? ?out|timeout/i,
    message:
      "This is taking too long. Check your internet connection and try again.",
  },
  {
    pattern:
      /jwt expired|invalid jwt|refresh token|auth session missing|not authenticated/i,
    message: "Your session has expired. Please sign in again.",
  },
  {
    pattern:
      /row-level security|permission denied|insufficient privilege|\b42501\b/i,
    message:
      "You don't have permission to do this. Ask your administrator if you need access.",
  },
  {
    pattern: /duplicate key|unique constraint|\b23505\b/i,
    message:
      "This already exists. Check for a duplicate entry and try again.",
  },
  {
    pattern: /foreign key|\b23503\b/i,
    message:
      "This is linked to other records, so it can't be changed or removed yet.",
  },
  {
    pattern: /not-null constraint|null value in column|\b23502\b/i,
    message:
      "Some required information is missing. Fill in every field marked with * and try again.",
  },
  {
    pattern:
      /check constraint|invalid input syntax|invalid input value|\b23514\b|\b22P02\b/i,
    message:
      "Some of the information isn't in the right format. Check what you entered and try again.",
  },
  {
    pattern:
      /PGRST\d+|schema cache|(relation|column|function) .* does not exist/i,
    message:
      "This feature isn't available right now. Please tell your administrator.",
  },
  {
    pattern:
      /non-2xx status code|request failed \(5\d\d\)|internal server error|server communication error|server is unavailable|bad gateway|service unavailable/i,
    message:
      "Something went wrong on our side. Please try again in a moment. If it keeps happening, tell your administrator.",
  },
  {
    pattern: /^request failed \(4\d\d\)$/i,
    message: "That didn't work. Check what you entered and try again.",
  },
];

export const friendlyErrorMessage = (message: string): string => {
  const rule = RULES.find(({ pattern }) => pattern.test(message));
  return rule ? rule.message : message;
};
