const assert = require('node:assert/strict');
const test = require('node:test');

const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');
const reports = require('../lib/reports');

function billedOrder(items, coupon = '') {
  const { subtotal, discount, tax, total } = pricing.computeTotals(items, coupon);
  return { id: 1, items, coupon, subtotal, discount, tax, total };
}

function amounts({ subtotal, discount, tax, cgst, sgst, total }) {
  return { subtotal, discount, tax, cgst, sgst, total };
}

test('invoice shows the billed total and discounted GST for a mixed-rate order', () => {
  const order = billedOrder([
    { name: 'Rice', hsn: '1006', price: 100, qty: 1 },
    { name: 'Ghee', hsn: '0405', price: 100, qty: 2 },
  ], 'FLAT50');

  const html = invoice.render(order);
  assert.match(html, /Invoice Total<\/td><td class="r">₹274\.17/);
  assert.match(html, /CGST \+ SGST \(Total GST\)<\/td><td class="r">₹24\.17/);
  assert.match(html, />5%<\/td><td class="r">₹4\.17/);
  assert.match(html, />12%<\/td><td class="r">₹20\.00/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});

test('checkout apportions a flat discount before applying each HSN rate', () => {
  const items = [
    { name: 'Rice', hsn: '1006', price: 100, qty: 1 },
    { name: 'Ghee', hsn: '0405', price: 100, qty: 2 },
  ];
  const billed = pricing.computeTotals(items, 'FLAT50');

  assert.deepEqual(amounts(billed), {
    subtotal: 300, discount: 50, tax: 24.17, cgst: 12.09, sgst: 12.08, total: 274.17,
  });
  assert.deepEqual(
    billed.lines.map(({ gstPercent, discount, taxable, tax }) => ({ gstPercent, discount, taxable, tax })),
    [
      { gstPercent: 5, discount: 16.67, taxable: 83.33, tax: 4.17 },
      { gstPercent: 12, discount: 33.33, taxable: 166.67, tax: 20 },
    ],
  );
});

test('invoice and checkout agree for a full-price item using fallback GST', () => {
  const items = [{ name: 'Unclassified item', price: 100, qty: 2 }];
  const figures = invoice.computeInvoiceFigures(billedOrder(items));

  assert.deepEqual(amounts(figures), {
    subtotal: 200, discount: 0, tax: 36, cgst: 18, sgst: 18, total: 236,
  });
  assert.deepEqual(amounts(pricing.computeTotals(items)), amounts(figures));
  assert.doesNotMatch(invoice.render(billedOrder(items)), /Accountant Reconciliation Notice/);
});

test('invoice uses the checkout HSN rate for each line', () => {
  const items = [
    { name: 'Rice', hsn: '1006', price: 100, qty: 1 },
    { name: 'Ghee', hsn: '0405', price: 100, qty: 2 },
  ];
  const order = billedOrder(items);
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(order.total, 329);
  assert.equal(order.tax, 29);
  assert.deepEqual(amounts(figures), {
    subtotal: 300, discount: 0, tax: 29, cgst: 14.5, sgst: 14.5, total: 329,
  });
  assert.deepEqual(
    figures.rows.map(({ hsn, gstPercent, lineTax }) => ({ hsn, gstPercent, lineTax })),
    [
      { hsn: '1006', gstPercent: 5, lineTax: 5 },
      { hsn: '0405', gstPercent: 12, lineTax: 24 },
    ],
  );
});

test('invoice applies the checkout discount cap before GST', () => {
  const items = [{ name: 'Bulk item', price: 1000, qty: 2, gstRate: 18 }];
  const order = billedOrder(items, 'SAVE10');

  assert.deepEqual(amounts(pricing.computeTotals(items, order.coupon)), {
    subtotal: 2000, discount: 150, tax: 333, cgst: 166.5, sgst: 166.5, total: 2183,
  });
  assert.deepEqual(amounts(invoice.computeInvoiceFigures(order)), {
    subtotal: 2000, discount: 150, tax: 333, cgst: 166.5, sgst: 166.5, total: 2183,
  });
});

test('invoice calculations respect checkout coupon eligibility rules', () => {
  const ineligibleCoupons = [
    { code: 'FLAT50', price: 100, invoiceTotal: 118 },
    { code: 'DIWALI20', price: 1000, invoiceTotal: 1180 },
  ];

  for (const { code, price, invoiceTotal } of ineligibleCoupons) {
    const order = billedOrder([{ name: 'Test item', price, qty: 1 }], code);
    const figures = invoice.computeInvoiceFigures(order);

    assert.equal(order.discount, 0, code);
    assert.equal(figures.discount, 0, code);
    assert.equal(figures.total, invoiceTotal, code);
  }
});

test('invoice uses the checkout interpretation of fractional and zero GST rates', () => {
  const items = [
    { name: 'Fractional GST rate', price: 100, qty: 1, gstRate: 0.05 },
    { name: 'Zero GST rate', price: 100, qty: 1, gstRate: 0 },
  ];
  const billed = pricing.computeTotals(items);
  const figures = invoice.computeInvoiceFigures(billedOrder(items));

  assert.deepEqual(billed.lines.map(({ tax }) => tax), [5, 0]);
  assert.deepEqual(figures.rows.map(({ lineTax }) => lineTax), [5, 0]);
  assert.equal(billed.total, 205);
  assert.equal(figures.total, 205);
});

test('invoice GST summary uses the sum of rounded checkout line taxes', () => {
  const items = [
    { name: 'First small item', price: 0.03, qty: 1 },
    { name: 'Second small item', price: 0.03, qty: 1 },
  ];
  const billed = pricing.computeTotals(items);
  const figures = invoice.computeInvoiceFigures(billedOrder(items));

  assert.deepEqual(figures.rows.map(({ lineTax }) => lineTax), [0.01, 0.01]);
  assert.deepEqual(amounts(figures), {
    subtotal: 0.06, discount: 0, tax: 0.02, cgst: 0.01, sgst: 0.01, total: 0.08,
  });
  assert.deepEqual(amounts(billed), {
    subtotal: 0.06, discount: 0, tax: 0.02, cgst: 0.01, sgst: 0.01, total: 0.08,
  });
});

test('invoice and reconciliation flag a saved GST mismatch even when totals agree', () => {
  const order = {
    ...billedOrder([{ name: 'Test item', price: 100, qty: 1 }], 'WELCOME'),
    discount: 5.9,
    tax: 18,
  };
  const report = reports.getGstReconciliation({ orders: [order] });

  assert.equal(report.totalChecked, 1);
  assert.equal(report.mismatchCount, 1);
  assert.equal(report.totalDelta, 0);
  const [row] = report.rows;
  assert.equal(row.matched, false);
  assert.equal(row.ledgerTax, 18);
  assert.equal(row.invoiceTax, 17.1);
  assert.equal(row.ledgerTotal, 112.1);
  assert.equal(row.invoiceTotal, 112.1);
  assert.equal(row.delta, 0);
  const html = invoice.render(order);
  assert.match(html, /CGST \+ SGST \(Total GST\)<\/td><td class="r">₹18\.00/);
  assert.match(html, /Accountant Reconciliation Notice/);
  assert.match(html, /The original per-item GST breakdown is unavailable/);
  assert.match(html, /<td class="r">—<\/td><td class="r">—<\/td>/);
});

test('invoice preserves the saved total when current pricing cannot reproduce it', () => {
  const order = {
    ...billedOrder([{ name: 'Rice', hsn: '1006', price: 100, qty: 1 }]),
    tax: 18,
    total: 118,
  };

  const html = invoice.render(order);
  assert.match(html, /Invoice Total<\/td><td class="r">₹118\.00/);
  assert.match(html, /CGST \+ SGST \(Total GST\)<\/td><td class="r">₹18\.00/);
  assert.match(html, /The original per-item GST breakdown is unavailable/);
});

test('invoice labels per-item GST as recalculated even when saved totals match', () => {
  const order = {
    id: 1,
    items: [
      { name: 'Rice', hsn: '1006', price: 100, qty: 1 },
      { name: 'Test item', price: 262.62, qty: 1, gstRate: 0.05 },
    ],
    subtotal: 362.62,
    discount: 0,
    tax: 18.13,
    total: 380.75,
  };

  const html = invoice.render(order);
  assert.match(html, />Recalculated GST %<\/th>/);
  assert.match(html, />Recalculated GST Amt<\/th>/);
  assert.match(html, />5%<\/td><td class="r">₹5\.00/);
  assert.match(html, />5%<\/td><td class="r">₹13\.13/);
});

test('reconciliation flags offsetting saved subtotal and discount differences', () => {
  const order = {
    ...billedOrder([{ name: 'Test item', price: 300, qty: 1 }], 'FLAT50'),
    subtotal: 301,
    discount: 51,
  };

  const report = reports.getGstReconciliation({ orders: [order] });
  assert.equal(report.mismatchCount, 1);
  assert.equal(report.totalDelta, 0);
  assert.equal(report.rows[0].ledgerSubtotal, 301);
  assert.equal(report.rows[0].recalculatedSubtotal, 300);
  assert.match(invoice.render(order), /Accountant Reconciliation Notice/);
});

test('reconciliation marks missing or invalid saved amounts as unavailable', () => {
  const order = billedOrder([{ name: 'Rice', hsn: '1006', price: 100, qty: 1 }]);
  delete order.total;
  order.tax = 'unavailable';

  const report = reports.getGstReconciliation({ orders: [order] });
  assert.equal(report.mismatchCount, 1);
  assert.equal(report.missingTotalCount, 1);
  assert.equal(report.totalDelta, 0);
  const [row] = report.rows;
  assert.equal(row.ledgerTotal, null);
  assert.equal(row.ledgerTax, null);
  assert.equal(row.delta, null);
  assert.equal(row.invoiceTotal, 105);
  assert.equal(row.invoiceTax, 5);
  const html = invoice.render(order);
  assert.match(html, /CGST \+ SGST \(Total GST\)<\/td><td class="r">Unavailable/);
  assert.match(html, /Invoice Total<\/td><td class="r">Unavailable/);
});

test('reconciliation counts unavailable totals separately from the known variance', () => {
  const billed = billedOrder([{ name: 'Rice', hsn: '1006', price: 100, qty: 1 }]);
  const orders = [{ ...billed, total: 118 }, { ...billed, id: 2, total: null }];
  const report = reports.getGstReconciliation({ orders });
  const dashboard = reports.getDashboardSummary({ orders });

  assert.equal(report.missingTotalCount, 1);
  assert.equal(report.totalDelta, 13);
  assert.equal(dashboard.reconciliationMissingTotalCount, 1);
  assert.equal(dashboard.reconciliationTotalDelta, 13);
});

test('invoice shows available saved amounts without mixing in a recalculated total', () => {
  const order = billedOrder([{ name: 'Rice', hsn: '1006', price: 100, qty: 1 }]);
  delete order.total;
  order.tax = 18;

  const html = invoice.render(order);
  assert.match(html, /CGST \+ SGST \(Total GST\)<\/td><td class="r">₹18\.00/);
  assert.match(html, /Invoice Total<\/td><td class="r">Unavailable/);
});

test('reconciliation skips cancelled orders and sums absolute total differences', () => {
  const rice = billedOrder([{ name: 'Rice', hsn: '1006', price: 100, qty: 1 }]);
  const bulk = billedOrder([{ name: 'Bulk item', price: 2000, qty: 1 }], 'SAVE10');
  const matching = billedOrder([{ name: 'Test item', price: 100, qty: 1 }]);
  const orders = [
    { ...rice, id: 1, tax: 18, total: 118 },
    { ...bulk, id: 2, status: 'pending', discount: 236, tax: 360, total: 2124 },
    { ...matching, id: 3 },
    { ...rice, id: 4, status: 'cancelled' },
  ];

  const report = reports.getGstReconciliation({ orders });

  assert.equal(report.totalChecked, 3);
  assert.equal(report.mismatchCount, 2);
  assert.equal(report.totalDelta, 72);
  assert.deepEqual(
    report.rows.map(({ orderId, delta, matched }) => ({ orderId, delta, matched })),
    [
      { orderId: 1, delta: -13, matched: false },
      { orderId: 2, delta: 59, matched: false },
      { orderId: 3, delta: 0, matched: true },
    ],
  );
});
