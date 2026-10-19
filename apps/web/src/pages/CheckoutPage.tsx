import { formatCurrency } from '@shared/utils';

export function CheckoutPage() {
  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-slate-100">
      <div className="mx-auto max-w-3xl rounded-3xl border border-slate-800 bg-slate-900 p-8">
        <p className="text-xs uppercase tracking-[0.25em] text-cyan-400">Checkout</p>
        <h1 className="mt-3 text-3xl font-bold">Complete your purchase</h1>

        <div className="mt-8 grid gap-6 md:grid-cols-[1.2fr_0.8fr]">
          <div className="rounded-2xl border border-slate-700 bg-slate-950 p-5">
            <p className="text-sm text-slate-400">Selected product</p>
            <h2 className="mt-2 text-2xl font-semibold">DonasiX3</h2>
            <p className="mt-3 text-slate-300">Professional event donation management system</p>
            <div className="mt-6 space-y-3 text-sm text-slate-300">
              <div className="flex justify-between"><span>Subtotal</span><span>{formatCurrency(199)}</span></div>
              <div className="flex justify-between"><span>License</span><span>1 year</span></div>
              <div className="flex justify-between"><span>Environment</span><span>Production</span></div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-700 bg-slate-950 p-5">
            <p className="text-sm text-slate-400">Payment</p>
            <div className="mt-4 space-y-4">
              <button className="w-full rounded-lg bg-cyan-500 px-4 py-3 font-semibold text-slate-950">Pay with QR</button>
              <button className="w-full rounded-lg border border-slate-700 px-4 py-3 font-semibold text-slate-100">Manual approval</button>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
