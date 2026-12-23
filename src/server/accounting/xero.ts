// Xero-ready accounting export (PRD §05 "Accounting-ready", §14 future Xero API).
// This is a DATA SHAPE + mapping boundary, not a live Xero integration — we do
// not pretend a full Xero connection exists (A10). The shape mirrors Xero's
// Invoices API so switching on the real integration later is a thin step.

export interface XeroLineItem {
  Description: string;
  Quantity: number;
  UnitAmount: number; // major units, ex-tax
  LineAmount: number; // major units, ex-tax
  TaxType: string;
  AccountCode: string;
}

export interface XeroInvoice {
  Type: 'ACCREC'; // accounts receivable
  InvoiceNumber: string;
  Reference: string;
  Date: string; // YYYY-MM-DD
  Contact: { Name: string; EmailAddress?: string };
  CurrencyCode: string;
  Status: 'AUTHORISED';
  LineAmountTypes: 'Exclusive';
  LineItems: XeroLineItem[];
  SubTotal: number;
  TotalTax: number;
  Total: number;
}

interface OrderForExport {
  humanId: string;
  currency: string;
  subtotal: number; // pence ex-VAT
  discount: number; // pence
  vat: number; // pence
  total: number; // pence inc-VAT
  createdAt: Date;
  customerName: string;
  customerEmail: string;
  lines: { description: string; quantity: number; unitPrice: number; lineTotal: number }[];
}

const toMajor = (pence: number) => Math.round(pence) / 100;

export function toXeroInvoice(order: OrderForExport, invoiceNumber: string): XeroInvoice {
  const lineItems: XeroLineItem[] = order.lines.map((l) => ({
    Description: l.description,
    Quantity: l.quantity,
    UnitAmount: toMajor(l.unitPrice),
    LineAmount: toMajor(l.lineTotal),
    TaxType: 'OUTPUT2', // Xero UK 20% VAT on income (DEMO — confirm, A1/A6)
    AccountCode: '200', // Sales (DEMO — confirm chart of accounts)
  }));

  // Represent discount as a negative line so SubTotal reconciles.
  if (order.discount > 0) {
    lineItems.push({
      Description: 'Volume discount',
      Quantity: 1,
      UnitAmount: -toMajor(order.discount),
      LineAmount: -toMajor(order.discount),
      TaxType: 'OUTPUT2',
      AccountCode: '200',
    });
  }

  const subTotal = toMajor(order.subtotal - order.discount);

  return {
    Type: 'ACCREC',
    InvoiceNumber: invoiceNumber,
    Reference: order.humanId,
    Date: order.createdAt.toISOString().slice(0, 10),
    Contact: { Name: order.customerName || order.customerEmail, EmailAddress: order.customerEmail },
    CurrencyCode: order.currency,
    Status: 'AUTHORISED',
    LineAmountTypes: 'Exclusive',
    LineItems: lineItems,
    SubTotal: subTotal,
    TotalTax: toMajor(order.vat),
    Total: toMajor(order.total),
  };
}
