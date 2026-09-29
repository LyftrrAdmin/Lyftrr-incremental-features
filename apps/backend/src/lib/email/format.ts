/** IST is the platform's display timezone; null means the session isn't scheduled yet. */
export function formatSessionDate(iso: string | null): string {
  if (!iso) return 'To be scheduled';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(iso));
}

export function formatAmountInr(amountInr: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amountInr);
}
