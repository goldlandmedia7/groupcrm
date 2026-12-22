/**
 * Turns the reason a row was refused into a sentence a person can act on.
 *
 * The database's own text is kept when it already explains itself (for example
 * the stage rule "To move this deal to Won, add: Budget"); common technical
 * errors are reworded with the column they are about.
 */
export function describeImportError(reason: unknown): string {
  const { code, message } = readError(reason);

  const notNull = /null value in column "([^"]+)"/i.exec(message);
  if (code === "23502" || notNull) {
    const column = notNull?.[1];
    return column
      ? `The "${column}" column is empty, but every row needs it.`
      : "A required column is empty.";
  }

  if (code === "42501" || /row-level security/i.test(message)) {
    return "You don't have permission to add these records for the selected company.";
  }

  if (code === "23503" || /foreign key constraint/i.test(message)) {
    return `It refers to a record that doesn't exist (${message}).`;
  }

  const badValue = /invalid input syntax for type (\w+): "([^"]*)"/i.exec(
    message,
  );
  if (code === "22P02" || badValue) {
    return badValue
      ? `"${badValue[2]}" is not a valid ${badValue[1] === "bigint" || badValue[1] === "integer" ? "whole number" : badValue[1]}.`
      : message;
  }

  return message || "Unknown error";
}

function readError(reason: unknown): { code?: string; message: string } {
  if (typeof reason === "string") return { message: reason };
  if (reason && typeof reason === "object") {
    const record = reason as {
      code?: unknown;
      message?: unknown;
      body?: { code?: unknown; message?: unknown };
    };
    const code = record.code ?? record.body?.code;
    const message = record.message ?? record.body?.message;
    return {
      code: typeof code === "string" ? code : undefined,
      message: typeof message === "string" ? message : String(reason),
    };
  }
  return { message: String(reason) };
}
