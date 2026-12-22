/**
 * Prints the mounted document. The browser names a saved PDF after the page
 * title, so it is set to the document number for the duration.
 */
export const printDocument = (fileName: string): void => {
  const previousTitle = document.title;
  document.title = fileName;
  try {
    window.print();
  } finally {
    document.title = previousTitle;
  }
};

export const formatAED = (value: number): string =>
  new Intl.NumberFormat("en-AE", {
    style: "currency",
    currency: "AED",
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
