import type { Response } from 'express';

// Shared HTTP shapes for the invoice-download routes (sessions + plan orders),
// so both answer identically. The `error` codes are the existing contract;
// `message` is human-readable text the mobile app shows verbatim for codes it
// has no mapping for (see its getErrorMessage), so no client change is needed.

export const INVOICE_MESSAGE = {
  noPayment: 'No payment has been completed for this session yet.',
  noCustomerInvoice: 'This purchase was made through the App Store or Google Play — download your receipt from there.',
  pending: 'Your invoice is still being generated. Please try again in a minute.',
  unavailable: 'Invoices are temporarily unavailable. Please try again later.',
} as const;

export function sendInvoicePdf(res: Response, filename: string, pdf: Buffer): void {
  res.status(200);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Length', String(pdf.length));
  res.end(pdf);
}

export function sendInvoiceNotAvailable(res: Response, message: string): void {
  res.status(409).json({ error: 'invoice_not_available', message });
}

export function sendInvoiceUnavailable(res: Response): void {
  res.status(503).json({ error: 'service_unavailable', message: INVOICE_MESSAGE.unavailable });
}
