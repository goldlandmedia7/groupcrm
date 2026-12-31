import { DEFAULT_VAT_PERCENT } from "../quotes/quoteFormModel";

/** UAE standard rate: projects do not store a rate of their own. */
export const PROJECT_VAT_PERCENT = DEFAULT_VAT_PERCENT;

/** VAT on a contract amount, and the amount with VAT, to the fils. */
export const contractWithVat = (contract: number) => {
  const vat = Math.round(contract * PROJECT_VAT_PERCENT) / 100;
  return { vat, total: Math.round((contract + vat) * 100) / 100 };
};
